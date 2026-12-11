/**
 * The detail hero for money being saved up: which payment or target it is for, how much is
 * there, what the plan still adds, and whether that is ahead of, on, or behind the plan. Pure.
 */
import type { OccurrenceSaving } from '#/features/planning/data/occurrenceSaving'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type { GoalStatus } from '#/features/planning/data/status'
import type { CurrencyCode } from '#/lib/currency'
import { toMajor } from '#/lib/currency'
import { cycleDate } from './billCycles'
import { dayMonth, dueIn, money, monthYear, perPeriod } from './format'
import type { Chip } from './itemCopy'

/** Parts of the whole, 0–1: saved, still planned, not covered; and where the plan expected it now. */
export type SavingFill = {
  saved: number
  planned: number
  short: number
  expected: number | null
}

export type SavingView = {
  title: string
  when: string | null
  figure: string
  fill: SavingFill
  chip: Chip
  lines: string[]
}

/** Within a whole unit counts as on plan. */
const nearly = (minor: number, currency: CurrencyCode) =>
  Math.abs(toMajor(minor, currency)) < 1

function fillOf(
  whole: number,
  saved: number,
  planned: number,
  short: number,
  expected: number | null,
): SavingFill {
  if (whole <= 0) return { saved: 0, planned: 0, short: 0, expected: null }
  const part = (v: number) => Math.max(0, Math.min(1, v / whole))
  const s = part(saved)
  const p = Math.min(1 - s, part(planned))
  return {
    saved: s,
    planned: p,
    short: Math.min(1 - s - p, part(short)),
    expected: expected !== null && expected > 0 ? part(expected) : null,
  }
}

/** Ahead / on / behind the plan, from what is there against what the plan expected by now. */
function paceChip(
  saved: number,
  expected: number | null,
  currency: CurrencyCode,
): Chip {
  if (expected === null) return { tone: 'blue', label: 'On track' }
  const diff = saved - expected
  if (nearly(diff, currency)) return { tone: 'blue', label: 'On track' }
  return diff > 0
    ? { tone: 'ok', label: `${money(diff, currency)} ahead` }
    : { tone: 'warn', label: `${money(-diff, currency)} behind` }
}

/**
 * One due date of a saved-up bill. The date being saved for now is "This payment"; a later one
 * money already goes toward is "Next payment", so it is always clear which one a set-aside is for.
 */
export function occurrenceSavingView(
  s: OccurrenceSaving,
  currency: CurrencyCode,
  calendar: PayCalendar,
  today: string,
  isNext: boolean,
): SavingView {
  const c = currency
  const date = cycleDate(s.occurrence, today)
  const left = Math.max(0, s.amount - s.saved)
  const own = s.saved - s.fromOthers
  const covered = left === 0
  const chip: Chip = covered
    ? { tone: 'ok', label: 'Fully set aside' }
    : s.short > 0
      ? { tone: 'danger', label: `${money(s.short, c)} short` }
      : isNext
        ? { tone: 'blue', label: 'Saving early' }
        : paceChip(own, s.expected, c)

  const lines: string[] = []
  if (s.fromOthers > 0)
    lines.push(
      `${money(s.fromOthers, c)} is covered by ${s.othersLabels.length ? s.othersLabels.join(', ') : 'someone else'}, so your part is ${money(s.amount - s.fromOthers, c)}.`,
    )
  if (covered) lines.push(`Ready for ${date}.`)
  else {
    lines.push(`${money(left, c)} still to set aside before ${date}.`)
    if (s.next)
      lines.push(
        s.lastOn && s.lastOn !== s.next.date
          ? `Next ${money(s.next.amount, c)} on ${dayMonth(s.next.date)}, then ${perPeriod(calendar)} until ${dayMonth(s.lastOn)}.`
          : `The last ${money(s.next.amount, c)} goes aside on ${dayMonth(s.next.date)}.`,
      )
    if (s.short > 0)
      lines.push(
        `Pay before then only covers ${money(s.saved + s.planned, c)} of it.`,
      )
    if (s.expected !== null && s.expected > 0 && !nearly(own - s.expected, c))
      lines.push(`The plan had ${money(s.expected, c)} set aside by today.`)
  }

  return {
    title: `${isNext ? 'Next payment' : 'This payment'} · ${date}`,
    when: isNext ? null : dueIn(s.occurrence, today),
    figure: `${money(s.saved, c)} of ${money(s.amount, c)}`,
    fill: fillOf(
      s.amount,
      s.saved,
      s.planned,
      s.short,
      s.expected === null ? null : s.expected + s.fromOthers,
    ),
    chip,
    lines,
  }
}

/**
 * A goal with a target: what is saved, what the plan adds by its date, and how that compares
 * with the stored plan. `behind` is the stored plan's (negative when ahead); null without one.
 */
export function goalSavingView(
  status: Pick<
    GoalStatus,
    'progress' | 'target' | 'state' | 'slipsTo' | 'shortBy' | 'finish'
  >,
  planned: number,
  behind: number | null,
  dueDate: string | null,
  currency: CurrencyCode,
): Omit<SavingView, 'chip'> & { pace: Chip | null } {
  const c = currency
  const left = Math.max(0, status.target - status.progress)
  const expected =
    behind !== null ? Math.max(0, status.progress + behind) : null
  const short = dueDate ? Math.max(0, left - planned) : 0
  const lines: string[] = []
  if (left === 0) lines.push('Target reached.')
  else {
    lines.push(
      dueDate
        ? `${money(left, c)} to go by ${monthYear(dueDate)}.`
        : `${money(left, c)} to go.`,
    )
    if (status.state === 'short' && status.slipsTo)
      lines.push(
        `At this pace it gets there around ${monthYear(status.slipsTo)}.`,
      )
    else if (status.finish)
      lines.push(`At this pace it gets there in ${monthYear(status.finish)}.`)
    if (expected !== null && behind !== null && !nearly(behind, c))
      lines.push(`The plan had ${money(expected, c)} saved by today.`)
  }
  return {
    title: 'Saved so far',
    when: null,
    figure: `${money(status.progress, c)} of ${money(status.target, c)}`,
    fill: fillOf(status.target, status.progress, planned, short, expected),
    pace:
      behind === null || left === 0 || nearly(behind, c)
        ? null
        : behind > 0
          ? { tone: 'warn', label: `${money(behind, c)} behind plan` }
          : { tone: 'ok', label: `${money(-behind, c)} ahead of plan` },
    lines,
  }
}
