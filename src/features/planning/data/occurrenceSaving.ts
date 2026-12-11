/**
 * How a saved-up bill stands, one due date at a time: what is set aside for that date, what the
 * plan still sets aside before it, what it can't cover, and — for the date being saved for now —
 * where the stored plan expected the savings to be by today. Bill currency throughout. Pure.
 */
import type { LocalBill, LocalPlanned } from '#/db/types'
import type { PlannerInputs, PlannerState } from '#/features/planned/data/state'
import { remainderOf } from '#/features/planned/data/settle'
import { isLiveSetAside } from '#/features/setAsides/data/totals'
import { convertMinor } from '#/lib/currency'
import { roundedSchedule, tracksOf } from './funding'
import type { FundingPlan } from './funding'
import {
  occurrenceAmount,
  occurrenceBefore,
  occurrenceFrom,
  openOccurrences,
  paymentRowsOf,
} from './occurrences'

export type OccurrenceSaving = {
  occurrence: string
  amount: number
  /** Set aside for it, plus anything already paid on it. */
  saved: number
  /** The part of `saved` held outside the wallets — money someone else covers. */
  fromOthers: number
  /** Where that money is held, as named on its set-asides. */
  othersLabels: string[]
  /** What the plan still sets aside for it before it is due. */
  planned: number
  /** What the plan can't cover by the due date. */
  short: number
  /** The plan's next set-aside for it; null when none is left. */
  next: { date: string; amount: number } | null
  /** The last payday the plan sets aside for it on. */
  lastOn: string | null
  /**
   * Where the stored plan expected your own part of `saved` (without `fromOthers`) to be by
   * today; null for a later date.
   */
  expected: number | null
}

/**
 * The due date being saved for now, then the next one once money goes toward it (something
 * set aside for it already, or a set-aside planned before the first one is due).
 */
export function occurrenceSavings(
  bill: LocalBill,
  inputs: PlannerInputs,
  state: PlannerState,
  today: string,
): OccurrenceSaving[] {
  if (bill.closedAt !== null) return []
  const payments = paymentRowsOf(bill.id, inputs.planned)
  const [first, second] = openOccurrences(
    bill,
    payments,
    state.funding.horizonEnd,
  )
  if (!first) return []
  const current = savingOf(bill, first, payments, inputs, state, today, true)
  if (!second) return [current]
  const next = savingOf(bill, second, payments, inputs, state, today, false)
  const startedEarly =
    next.saved > 0 || (next.next !== null && next.next.date <= first)
  return startedEarly ? [current, next] : [current]
}

function savingOf(
  bill: LocalBill,
  occurrence: string,
  payments: ReadonlyMap<string, LocalPlanned>,
  inputs: PlannerInputs,
  state: PlannerState,
  today: string,
  isCurrent: boolean,
): OccurrenceSaving {
  const { funding } = state
  const row = payments.get(occurrence)
  const amount = occurrenceAmount(bill, row)
  const paid = row
    ? row.amount - remainderOf(row, state.index, inputs.rates)
    : 0
  const held = inputs.setAsides
    .filter(
      (a) =>
        isLiveSetAside(a) &&
        a.billId === bill.id &&
        a.occurrence === occurrence,
    )
    .map((a) => ({
      ...a,
      amount: convertMinor(a.amount, a.currency, bill.currency, inputs.rates),
    }))
  const outside = held.filter((a) => a.source === 'outside')
  const fromOthers = outside.reduce((sum, a) => sum + a.amount, 0)
  const saved = held.reduce((sum, a) => sum + a.amount, 0) + paid

  const track = tracksOf(funding, 'bill', bill.id).find(
    (t) => t.occurrence === occurrence,
  )
  const slots = track
    ? roundedSchedule(track.funded)
        .map((amt, k) => ({ date: funding.slots[k].date, amount: amt }))
        .filter((s) => s.amount > 0)
    : []
  const planned = slots.reduce((sum, s) => sum + s.amount, 0)
  const short = track
    ? Math.round(track.shortfall)
    : Math.max(0, amount - saved - planned)

  return {
    occurrence,
    amount,
    saved,
    fromOthers,
    othersLabels: [
      ...new Set(
        outside.map((a) => a.externalLabel?.trim() ?? '').filter(Boolean),
      ),
    ],
    planned,
    short: short > 0.5 ? short : 0,
    next: slots[0] ?? null,
    lastOn: slots.at(-1)?.date ?? null,
    expected: isCurrent
      ? expectedByNow(
          bill,
          occurrence,
          payments,
          inputs.planned,
          Math.max(0, amount - fromOthers),
          today,
        )
      : null,
  }
}

/** Σ the stored plan's set-asides for this cycle dated up to today, capped at `cap`. */
function expectedByNow(
  bill: LocalBill,
  occurrence: string,
  payments: ReadonlyMap<string, LocalPlanned>,
  planned: ReadonlyArray<LocalPlanned>,
  cap: number,
  today: string,
): number {
  const previous = occurrenceBefore(bill, payments, occurrence)
  const sum = planned
    .filter(
      (p) =>
        p.deleted === 0 &&
        p.role === 'set_aside' &&
        p.billId === bill.id &&
        p.date > previous &&
        p.date <= today &&
        p.date <= occurrence,
    )
    .reduce((s, p) => s + p.amount, 0)
  return Math.min(cap, sum)
}

/**
 * The due date a planned set-aside on `date` goes toward: the one the funding plan sets aside
 * for on that payday, else the first open one due on or after it.
 */
export function occurrenceForSetAside(
  bill: LocalBill,
  date: string,
  funding: FundingPlan,
  payments: ReadonlyMap<string, LocalPlanned>,
): string | null {
  const slot = funding.slots.findIndex((s) => s.date === date)
  if (slot >= 0) {
    const track = tracksOf(funding, 'bill', bill.id).find(
      (t) => roundedSchedule(t.funded)[slot] > 0,
    )
    if (track?.occurrence) return track.occurrence
  }
  return occurrenceFrom(bill, date, payments)
}
