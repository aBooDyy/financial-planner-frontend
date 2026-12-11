/**
 * Year ahead's saved-up bill and goal lanes: where each ramp, due marker and goal bar sits,
 * what each month puts toward it, how far along it is, and the tooltip each cell explains
 * itself with. Pure, over `buildYearAhead` and the plan's statuses.
 */
import type { LocalBill, LocalGoal } from '#/db/types'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type { BillStatus, GoalStatus } from '#/features/planning/data/status'
import type {
  YearAhead,
  YearMonth,
  YearRamp,
} from '#/features/planning/data/yearAhead'
import type { CurrencyCode } from '#/lib/currency'
import {
  dayMonth,
  figure,
  fullDate,
  money,
  monthYear,
  perPeriod,
} from './format'
import { repeatLabel } from './repeat'
import { monthIndex } from './yearView'

export type LaneTip = { title: string; lines: string[] }

export type LaneStatus = { text: string; warn: boolean }

/** One month column of a ramp or bar: its figure ("" for nothing) and its tooltip. */
export type LaneMonth = { amount: string; tip: LaneTip; target: boolean }

/** A bar's fill, as parts of the whole: set aside already, and still planned in the window. */
export type LaneFill = { saved: number; planned: number }

export type BillRamp = {
  from: number
  to: number
  fill: LaneFill
  short: boolean
  /** Per column from `from` to `to`. */
  months: LaneMonth[]
}

export type BillMarker = {
  index: number
  amount: string
  date: string
  short: boolean
  tip: LaneTip
}

export type BillLane = {
  billId: string
  name: string
  color: string
  sub: string
  status: LaneStatus | null
  markers: BillMarker[]
  ramps: BillRamp[]
}

type BillStatuses = Readonly<
  Record<
    string,
    Pick<BillStatus, 'state' | 'setAside' | 'behindBy' | 'shortBy'> | undefined
  >
>

/**
 * One lane per bill saved up for: a marker on each due month and, before it, a ramp of what
 * each month sets aside. A ramp never shares a column with a marker — what the next ramp
 * starts setting aside in a due month is told in that marker's tooltip instead.
 */
export function billLanes(
  ahead: YearAhead,
  bills: ReadonlyArray<LocalBill>,
  statuses: BillStatuses,
): BillLane[] {
  const lanes = new Map<string, BillLane>()
  const laneOf = (billId: string) => {
    const bill = bills.find((b) => b.id === billId)
    if (!bill) return null
    let lane = lanes.get(billId)
    if (!lane) {
      lane = {
        billId,
        name: bill.name,
        color: bill.color,
        sub: `${repeatLabel(bill)} · ${money(bill.amount, bill.currency)}`,
        status: billStatusLine(statuses[billId], bill.currency),
        markers: [],
        ramps: [],
      }
      lanes.set(billId, lane)
    }
    return { lane, bill }
  }

  ahead.months.forEach((m, index) => {
    for (const b of m.bigBills) {
      const found = laneOf(b.billId)
      if (!found) continue
      const cur = found.bill.currency
      const ramp = ahead.ramps.find(
        (r) => r.billId === b.billId && r.occurrence === b.occurrence,
      )
      const lines = [money(b.amount, cur)]
      if (ramp)
        lines.push(
          ramp.short > 0
            ? `${money(ramp.short, cur)} short by then`
            : 'Fully set aside by then',
        )
      found.lane.markers.push({
        index,
        amount: money(b.amount, cur),
        date: dayMonth(b.occurrence),
        short: (ramp?.short ?? 0) > 0,
        tip: { title: `Due ${fullDate(b.occurrence)}`, lines },
      })
    }
  })

  for (const r of ahead.ramps) {
    const found = laneOf(r.billId)
    if (!found) continue
    const cur = found.bill.currency
    let from = Math.max(0, monthIndex(ahead.months, r.from))
    const to = monthIndex(ahead.months, r.occurrence) - 1
    for (;;) {
      const marker = found.lane.markers.find((mk) => mk.index === from)
      if (!marker || from > to) break
      const add = r.byMonth[ahead.months[from].month] ?? 0
      if (add > 0)
        marker.tip.lines.push(
          `Also sets aside ${money(add, cur)} toward ${fullDate(r.occurrence)}`,
        )
      from++
    }
    if (to < from) continue
    const planned = sumOf(r.byMonth)
    found.lane.ramps.push({
      from,
      to,
      fill: fillOf(r.setAside, planned, r.amount),
      short: r.short > 0,
      months: ahead.months
        .slice(from, to + 1)
        .map((m) =>
          laneMonth(m, r.byMonth, r.setAside, cur, false, (add, total) => [
            add > 0
              ? `Sets aside ${money(add, cur)}`
              : 'Nothing set aside this month',
            `${money(total, cur)} of ${money(r.amount, cur)} by month end`,
          ]),
        ),
    })
  }
  return [...lanes.values()]
}

function billStatusLine(
  status: BillStatuses[string],
  currency: CurrencyCode,
): LaneStatus | null {
  if (!status) return null
  const saved = `${money(status.setAside, currency)} saved`
  switch (status.state) {
    case 'covered':
      return { text: 'Fully set aside', warn: false }
    case 'saving_up':
      return { text: `${saved} · on track`, warn: false }
    case 'behind':
      return {
        text: `${saved} · ${money(status.behindBy, currency)} behind`,
        warn: true,
      }
    case 'short':
      return {
        text: `${saved} · ${money(status.shortBy, currency)} short`,
        warn: true,
      }
    case 'not_set_aside':
      return { text: 'Not set aside yet', warn: true }
    case 'due':
      return { text: 'Due now', warn: true }
    default:
      return null
  }
}

export type GoalLane = {
  goalId: string
  name: string
  color: string
  /** "SR 5,500 of SR 13,000", or "SR 800 saved" without a target. */
  sub: string
  /** Inclusive month columns; null when the plan sets nothing aside in the window. */
  span: { from: number; to: number } | null
  /** Per column of `span`. */
  months: LaneMonth[]
  /** Null without a target. */
  fill: LaneFill | null
  status: LaneStatus
  /** The goal's own date, when it falls outside its bar. */
  target: { index: number; amount: string } | null
  slips: boolean
  paused: boolean
}

type GoalStatuses = Readonly<
  Record<
    string,
    | (Pick<GoalStatus, 'progress'> &
        Partial<Pick<GoalStatus, 'state' | 'behindBy'>>)
    | undefined
  >
>

export function goalLanes(
  ahead: YearAhead,
  goals: ReadonlyArray<LocalGoal>,
  calendar: PayCalendar,
  statuses: GoalStatuses,
): GoalLane[] {
  const last = ahead.months.length - 1
  return ahead.goals.flatMap((y) => {
    const goal = goals.find((g) => g.id === y.goalId)
    if (!goal) return []
    const cur = goal.currency
    const status = statuses[goal.id]
    const progress = status?.progress ?? 0
    const from = y.from ? Math.max(0, monthIndex(ahead.months, y.from)) : 0
    const end = y.finish ? monthIndex(ahead.months, y.finish) : last
    const to = Math.min(last, end)
    const span = y.from || y.paused ? { from, to: Math.max(from, to) } : null
    const targetIndex = y.target ? monthIndex(ahead.months, y.target) : -1
    const targetInWindow = targetIndex >= 0 && targetIndex <= last
    const onBar =
      span !== null && targetIndex >= span.from && targetIndex <= span.to
    const saved = money(progress, cur)
    return [
      {
        goalId: y.goalId,
        name: goal.name,
        color: goal.color,
        sub: goal.target
          ? `${saved} of ${money(goal.target, cur)}`
          : `${saved} saved`,
        span,
        months: span
          ? ahead.months
              .slice(span.from, span.to + 1)
              .map((m, k) =>
                laneMonth(
                  m,
                  y.byMonth,
                  progress,
                  cur,
                  onBar && span.from + k === targetIndex,
                  (add, total) => [
                    add > 0
                      ? `Puts aside ${money(add, cur)}`
                      : 'Nothing put aside this month',
                    goal.target
                      ? `${money(total, cur)} of ${money(goal.target, cur)} by month end`
                      : `${money(total, cur)} saved by month end`,
                    ...(onBar && span.from + k === targetIndex && goal.target
                      ? [`Goal date · ${money(goal.target, cur)}`]
                      : []),
                  ],
                ),
              )
          : [],
        fill: goal.target
          ? fillOf(progress, sumOf(y.byMonth), goal.target)
          : null,
        status: goalStatusLine(y, goal, status, calendar, last, end),
        target:
          targetInWindow && !onBar && goal.target
            ? { index: targetIndex, amount: money(goal.target, cur) }
            : null,
        slips: y.slips,
        paused: y.paused,
      },
    ]
  })
}

function goalStatusLine(
  y: YearAhead['goals'][number],
  goal: LocalGoal,
  status: GoalStatuses[string],
  calendar: PayCalendar,
  last: number,
  end: number,
): LaneStatus {
  const pace = `${money(y.perPaycheck, goal.currency)} ${perPeriod(calendar)}`
  if (y.paused) return { text: 'Paused', warn: false }
  if (status?.state === 'someday')
    return { text: 'Someday · no plan', warn: false }
  if (y.slips && y.slipsTo)
    return { text: `${pace} · slips to ${monthYear(y.slipsTo)}`, warn: true }
  if (status?.state === 'behind')
    return {
      text: `${money(status.behindBy ?? 0, goal.currency)} behind · ${pace}`,
      warn: true,
    }
  if (!goal.target) return { text: `${pace} · ongoing`, warn: false }
  if (y.finish && end > last)
    return { text: `${pace} · done ${monthYear(y.finish)}`, warn: false }
  return { text: `On track · ${pace}`, warn: false }
}

/** A column's figure and tooltip; `total` is what is held by the end of that month. */
function laneMonth(
  m: YearMonth,
  byMonth: YearRamp['byMonth'],
  already: number,
  currency: CurrencyCode,
  target: boolean,
  lines: (add: number, total: number) => string[],
): LaneMonth {
  const add = byMonth[m.month] ?? 0
  const total =
    already +
    Object.entries(byMonth)
      .filter(([month]) => month <= m.month)
      .reduce((sum, [, amount]) => sum + amount, 0)
  return {
    amount: add > 0 ? figure(add, currency) : '',
    tip: { title: monthYear(`${m.month}-01`), lines: lines(add, total) },
    target,
  }
}

function fillOf(saved: number, planned: number, whole: number): LaneFill {
  if (whole <= 0) return { saved: 0, planned: 0 }
  const s = Math.min(1, saved / whole)
  return { saved: s, planned: Math.min(1 - s, planned / whole) }
}

const sumOf = (byMonth: Record<string, number>) =>
  Object.values(byMonth).reduce((sum, v) => sum + v, 0)
