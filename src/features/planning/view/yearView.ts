/**
 * Year ahead's columns and month cards (04 §5, design §5): month columns, group notes, the
 * monthly-bill lanes and what a month holds. Pure, over `buildYearAhead`; the saved-up bill and
 * goal lanes are in `yearLanes.ts`.
 */
import type { LocalBill, LocalGoal } from '#/db/types'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type {
  YearAhead,
  YearBill,
  YearMonth,
  YearSetAside,
} from '#/features/planning/data/yearAhead'
import { frequencyMetaOf } from '#/features/goals/data/cadence'
import type { RatesMap } from '#/lib/config/rates'
import { convertMinor } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'
import { dayMonth, money, monthYear, perPeriod, signedMoney } from './format'
import { repeatLabel } from './repeat'

/** The lanes' label and month column widths (px): tight enough on a phone for about three months. */
export const laneWidths = (compact: boolean) =>
  compact ? { label: 124, month: 68 } : { label: 168, month: 86 }

/** The column of `iso`'s month: −1 before the window, `months.length` after it. */
export function monthIndex(
  months: ReadonlyArray<YearMonth>,
  iso: string,
): number {
  const key = iso.slice(0, 7)
  if (months.length === 0) return -1
  if (key < months[0].month) return -1
  const i = months.findIndex((m) => m.month === key)
  return i < 0 ? months.length : i
}

/** "Nov"; the year under the first month and every January. */
export function monthHead(
  months: ReadonlyArray<YearMonth>,
  i: number,
): { name: string; year: string | null } {
  const iso = `${months[i].month}-01`
  const [name, year] = monthYear(iso).split(' ')
  return {
    name,
    year: i === 0 || months[i].month.endsWith('-01') ? year : null,
  }
}

/**
 * The Bills and Goals group heads' notes: what the bills covered from each paycheck cost a
 * month, and what goals set aside a paycheck. Null when there is nothing to say.
 */
export function groupNotes(
  ahead: YearAhead,
  bills: ReadonlyArray<LocalBill>,
  goals: ReadonlyArray<LocalGoal>,
  base: CurrencyCode,
  rates: RatesMap,
  calendar: PayCalendar,
): { bills: string | null; goals: string | null } {
  const monthlyIds = eachPaycheckBillIds(ahead)
  const monthly = bills
    .filter((b) => monthlyIds.has(b.id) && b.frequency)
    .reduce(
      (sum, b) =>
        sum +
        (convertMinor(b.amount, b.currency, base, rates) *
          frequencyMetaOf(b, 'monthly').perYear) /
          12,
      0,
    )
  const pace = ahead.goals.reduce((sum, y) => {
    const goal = goals.find((g) => g.id === y.goalId)
    return goal
      ? sum + convertMinor(y.perPaycheck, goal.currency, base, rates)
      : sum
  }, 0)
  return {
    bills: monthly > 0 ? `${money(monthly, base)} a month` : null,
    goals: pace > 0 ? `${money(pace, base)} ${perPeriod(calendar)}` : null,
  }
}

export type MonthlyBillLane = {
  billId: string
  name: string
  color: string
  sub: string
  /** Per month column, the dates it falls due there ("Oct 1"); empty when none. */
  dates: string[][]
}

/** One lane per bill covered from each paycheck, under the Monthly bills total. */
export function monthlyBillLanes(
  ahead: YearAhead,
  bills: ReadonlyArray<LocalBill>,
): MonthlyBillLane[] {
  const lanes = new Map<string, MonthlyBillLane>()
  ahead.months.forEach((m, index) => {
    for (const item of m.monthlyBills.items) {
      const bill = bills.find((b) => b.id === item.billId)
      if (!bill) continue
      let lane = lanes.get(bill.id)
      if (!lane) {
        lane = {
          billId: bill.id,
          name: bill.name,
          color: bill.color,
          sub: `${repeatLabel(bill)} · ${money(bill.amount, bill.currency)}`,
          dates: ahead.months.map(() => []),
        }
        lanes.set(bill.id, lane)
      }
      lane.dates[index].push(dayMonth(item.occurrence))
    }
  })
  return [...lanes.values()]
}

export type MonthRow = {
  key: string
  kind: 'bill' | 'goal'
  ownerId: string
  name: string
  note: string
  amount: string
  color: string
}

/**
 * One month, read top to bottom: what comes in, what falls due (each bill once, a saved-up
 * bill marked as paid from its savings), what is put aside toward later bills and goals, and
 * what that leaves. Each-paycheck bills appear only as due, never again as a set-aside.
 */
export type MonthBreakdown = {
  income: string | null
  due: MonthRow[]
  /** What this month's pay sets aside for the each-paycheck bills. */
  paidFromIncome: string | null
  saving: MonthRow[]
  savingTotal: string | null
  /**
   * What this month's paydays bring less everything they set aside, as the plan counts it: a
   * bill already covered by earlier set-asides takes nothing more. Null without a payday.
   */
  left: { amount: string; short: boolean } | null
}

export function monthBreakdown(
  ahead: YearAhead,
  index: number,
  bills: ReadonlyArray<LocalBill>,
  goals: ReadonlyArray<LocalGoal>,
  base: CurrencyCode,
): MonthBreakdown {
  const m = ahead.months[index]
  const paycheckBills = eachPaycheckBillIds(ahead)
  const due: MonthRow[] = []

  const byBill = new Map<string, YearBill[]>()
  for (const item of m.monthlyBills.items)
    byBill.set(item.billId, [...(byBill.get(item.billId) ?? []), item])
  for (const [billId, items] of byBill) {
    const bill = bills.find((b) => b.id === billId)
    if (!bill) continue
    const dates = items.map((i) => dayMonth(i.occurrence))
    due.push({
      key: `p:${billId}`,
      kind: 'bill',
      ownerId: billId,
      name: bill.name,
      note: dates.length > 1 ? `${dates.length}× from ${dates[0]}` : dates[0],
      amount: money(
        items.reduce((sum, i) => sum + i.amountBase, 0),
        base,
      ),
      color: bill.color,
    })
  }
  for (const b of m.bigBills) {
    const bill = bills.find((x) => x.id === b.billId)
    if (!bill) continue
    due.push({
      key: `b:${b.billId}:${b.occurrence}`,
      kind: 'bill',
      ownerId: b.billId,
      name: bill.name,
      note: `${dayMonth(b.occurrence)} · from savings`,
      amount: money(b.amountBase, base),
      color: bill.color,
    })
  }
  for (const id of m.goalTargets) {
    const goal = goals.find((g) => g.id === id)
    if (!goal) continue
    due.push({
      key: `t:${id}`,
      kind: 'goal',
      ownerId: id,
      name: goal.name,
      note: 'goal date',
      amount: goal.target ? money(goal.target, goal.currency) : '',
      color: goal.color,
    })
  }

  const saving: MonthRow[] = []
  let savingTotal = 0
  for (const s of m.setAside.byOwner) {
    if (s.kind === 'bill' && paycheckBills.has(s.ownerId)) continue
    const owner =
      s.kind === 'bill'
        ? bills.find((b) => b.id === s.ownerId)
        : goals.find((g) => g.id === s.ownerId)
    if (!owner) continue
    savingTotal += s.amount
    saving.push({
      key: `s:${s.kind}:${s.ownerId}`,
      kind: s.kind,
      ownerId: s.ownerId,
      name: owner.name,
      note: savingNote(ahead, m.month, s),
      amount: money(s.amount, base),
      color: s.color || owner.color,
    })
  }

  const fromIncome = m.setAside.byOwner
    .filter((s) => s.kind === 'bill' && paycheckBills.has(s.ownerId))
    .reduce((sum, s) => sum + s.amount, 0)
  const left = m.fromPay === null ? null : m.fromPay - fromIncome - savingTotal
  return {
    income: m.income > 0 ? money(m.income, base) : null,
    due,
    paidFromIncome: fromIncome > 0 ? money(fromIncome, base) : null,
    saving,
    savingTotal: savingTotal > 0 ? money(savingTotal, base) : null,
    left:
      left === null
        ? null
        : { amount: signedMoney(left, base), short: left < 0 },
  }
}

/** "for Mar 15" toward the bill occurrence it saves for, "by Jun 2027" for a dated goal. */
function savingNote(ahead: YearAhead, month: string, s: YearSetAside): string {
  if (s.kind === 'goal') {
    const target = ahead.goals.find((g) => g.goalId === s.ownerId)?.target
    return target ? `by ${monthYear(target)}` : 'goal'
  }
  const ramp = ahead.ramps.find(
    (r) =>
      r.billId === s.ownerId &&
      r.from.slice(0, 7) <= month &&
      r.occurrence.slice(0, 7) >= month,
  )
  return ramp ? `for ${dueDayOf(ramp.occurrence, month)}` : 'bill'
}

const dueDayOf = (occurrence: string, month: string) =>
  occurrence.slice(0, 4) === month.slice(0, 4)
    ? dayMonth(occurrence)
    : monthYear(occurrence)

/** Bills each paycheck covers: what they set aside is the bill itself, not savings. */
function eachPaycheckBillIds(ahead: YearAhead): Set<string> {
  return new Set(
    ahead.months.flatMap((m) => m.monthlyBills.items.map((i) => i.billId)),
  )
}
