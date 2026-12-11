/**
 * Why the plan is short: for each bill or goal the funded plan can't cover in time, what it
 * needs by its date, what it holds, what its paydays will add, and why that isn't enough —
 * too few paydays, or pay taken first by what ranks ahead of it. Facts only: no fix is picked.
 */
import type { PlannerInputs, PlannerState } from '#/features/planned/data/state'
import { rateOf } from './funding'
import type { OwnerKind, Tier, TrackPlan } from './funding'
import { occurrenceAmount, paymentRowsOf } from './occurrences'
import { shortTracks } from './paycheck'
import type { EachPaycheck } from './paycheck'

/** A bill or goal paid before the short one from the same paydays, base currency. */
export type PaidFirst = { kind: OwnerKind; ownerId: string; amount: number }

export type ShortCause =
  /** Even all of the pay in its paydays (after everyday spending) is less than it needs. */
  | { kind: 'too_soon'; room: number }
  /** There was enough pay, but what ranks ahead of it took it first. */
  | { kind: 'crowded'; paidFirst: PaidFirst[]; everyday: number }

export type ShortItem = {
  kind: OwnerKind
  ownerId: string
  /** The bill's due date that falls short; null for a goal. */
  occurrence: string | null
  /** When it bites: the bill's due date, the goal's date. */
  deadline: string
  tier: Tier
  /** Owner currency from here to `shortBy`. */
  total: number
  /** Set aside (and, for a bill, paid) before today. */
  already: number
  /** What the paydays before the date will set aside. */
  coming: number
  shortBy: number
  /** Paydays it can be saved from, and the first and last of them. */
  paydays: number
  firstPayday: string
  lastPayday: string
  /** A bill's later due dates that fall short too. */
  laterShort: number
  cause: ShortCause
}

export type PaycheckOverrun = {
  income: number
  planned: number
  /** Each bill or goal's ask of the next paycheck, largest first, base currency. */
  asks: PaidFirst[]
  everyday: number
}

export type ShortfallView = {
  /** Earliest deadline first. */
  items: ShortItem[]
  /** Set when the plan asks more of a paycheck than it brings. */
  overrun: PaycheckOverrun | null
}

const sum = (values: ReadonlyArray<number>): number =>
  values.reduce((a, b) => a + b, 0)

function totalOf(t: TrackPlan, inputs: PlannerInputs): number {
  if (t.kind === 'goal')
    return inputs.goals.find((g) => g.id === t.ownerId)?.target ?? t.need
  const bill = inputs.bills.find((b) => b.id === t.ownerId)
  if (!bill || !t.occurrence) return t.need
  return occurrenceAmount(
    bill,
    paymentRowsOf(bill.id, inputs.planned).get(t.occurrence),
  )
}

function causeOf(
  index: number,
  state: PlannerState,
  inputs: PlannerInputs,
): ShortCause {
  const { tracks, slots, everydayPerSlot } = state.funding
  const t = tracks[index]
  const window = slots.slice(t.start, t.end + 1)
  const everyday = t.tier > 1 ? everydayPerSlot * window.length : 0
  const toOwner = rateOf(inputs.base, t.currency, inputs.rates)
  const room = Math.max(
    0,
    (sum(window.map((s) => s.capacity)) - everyday) * toOwner,
  )
  if (room < t.need) return { kind: 'too_soon', room: Math.round(room) }

  const byOwner = new Map<string, PaidFirst>()
  for (const other of tracks.slice(0, index)) {
    const taken =
      sum(other.funded.slice(t.start, t.end + 1)) *
      rateOf(other.currency, inputs.base, inputs.rates)
    if (taken <= 0) continue
    const key = `${other.kind}:${other.ownerId}`
    const held = byOwner.get(key)
    if (held) held.amount += taken
    else
      byOwner.set(key, {
        kind: other.kind,
        ownerId: other.ownerId,
        amount: taken,
      })
  }
  const paidFirst = [...byOwner.values()]
    .map((p) => ({ ...p, amount: Math.round(p.amount) }))
    .filter((p) => p.amount > 0)
    .sort((a, b) => b.amount - a.amount)
  return { kind: 'crowded', paidFirst, everyday: Math.round(everyday) }
}

function overrunOf(paycheck: EachPaycheck): PaycheckOverrun | null {
  if (paycheck.income === null || paycheck.left === null || paycheck.left >= 0)
    return null
  const asks = [
    ...paycheck.bills.items,
    ...paycheck.savingUp.items,
    ...paycheck.goals.items,
  ]
  const merged = new Map<string, PaidFirst>()
  for (const a of asks) {
    const key = `${a.kind}:${a.ownerId}`
    const held = merged.get(key)
    if (held) held.amount += a.amount
    else merged.set(key, { kind: a.kind, ownerId: a.ownerId, amount: a.amount })
  }
  return {
    income: paycheck.income,
    planned: paycheck.planned,
    asks: [...merged.values()].sort((a, b) => b.amount - a.amount),
    everyday: paycheck.everyday.total,
  }
}

export function explainShortfall(
  inputs: PlannerInputs,
  state: PlannerState,
  paycheck: EachPaycheck,
): ShortfallView {
  const { tracks, slots } = state.funding
  const short = shortTracks(state.funding)
  const seen = new Set<string>()
  const items: ShortItem[] = []
  for (const t of short) {
    const key = `${t.kind}:${t.ownerId}`
    if (seen.has(key) || t.deadline === null) continue
    seen.add(key)
    const total = Math.round(totalOf(t, inputs))
    const coming = Math.round(sum(t.funded))
    const shortBy = Math.round(t.shortfall)
    items.push({
      kind: t.kind,
      ownerId: t.ownerId,
      occurrence: t.occurrence,
      deadline: t.deadline,
      tier: t.tier,
      total,
      // From the other two, so the three parts always add up to the total.
      already: Math.max(0, total - coming - shortBy),
      coming,
      shortBy,
      paydays: t.end - t.start + 1,
      firstPayday: slots[t.start].date,
      lastPayday: slots[t.end].date,
      laterShort: short.filter(
        (o) => o !== t && o.kind === t.kind && o.ownerId === t.ownerId,
      ).length,
      cause: causeOf(tracks.indexOf(t), state, inputs),
    })
  }
  items.sort((a, b) => a.deadline.localeCompare(b.deadline))
  return { items, overrun: overrunOf(paycheck) }
}
