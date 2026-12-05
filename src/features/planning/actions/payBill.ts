/**
 * "Pay now" on a bill: pay any occurrence not paid yet — the next one, a later one ahead of time,
 * or an earlier one (skipped, or before `nextDue` with no payment on record) — in full or in
 * part. The payment settles that occurrence's planned row (made on the spot when the planner has
 * not generated one), releases what it had set aside in the paying wallet, and moves `nextDue`
 * on once the occurrence is settled. Money the occurrence holds outside the wallets can pay
 * first, when asked (`useOutside`): those set-asides are released as spent outside, and only the
 * rest — if any — is a transaction. What a settled occurrence still holds comes back as a
 * leftover report for the prompt.
 */
import { db } from '#/db/db'
import type { LocalBill, LocalPlanned, LocalSetAside } from '#/db/types'
import { plannedIdFor } from '#/features/planned/data/ids'
import {
  closeRest,
  confirmPlanned,
  settledNow,
  editPlannedAmount,
  reopenToPay,
  replanSettledOccurrence,
  settleVaryingRow,
  skipPlanned,
  syncBillNextDue,
} from '#/features/planned/data/mutations'
import { billOwner } from '#/features/planned/data/owners'
import { requestPlanRecalc } from '#/features/planned/data/recalcRequests'
import {
  closeCovered,
  currentRates,
  insertPlanned,
} from '#/features/planned/data/rows'
import { leftoverFor } from '#/features/planning/data/leftover'
import type { LeftoverReport } from '#/features/planning/data/leftover'
import {
  billOccurrences,
  earlierOccurrences,
  firstOpenOccurrence,
  paymentRowsOf,
} from '#/features/planning/data/occurrences'
import {
  heldInWallet,
  outsideCovers,
  releaseForPayment,
  releaseOutsideForPayment,
} from '#/features/setAsides/data/payment'
import { isoOf } from '#/features/planned/data/dates'
import { convertMinor } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'
import type { RatesMap } from '#/lib/config/rates'
import { useSessionStore } from '#/stores/session'
import { MoneyActionError } from './errors'

export type PayBillInput = {
  /** The occurrence (due date) paid; defaults to the next open one. */
  occurrence?: string
  /** In the bill's currency; defaults to what is still open on the occurrence. */
  amount?: number
  /** Defaults to the bill's paid-from wallet. */
  walletId?: string
  /** When it was paid; defaults to today. */
  date?: string
  note?: string | null
  /** Pay with what the occurrence holds outside the wallets first. */
  useOutside?: boolean
}

export type PayBillResult = {
  /** Null when money held outside paid it all. */
  transactionId: string | null
  /** The wallet that paid; null when money held outside paid it all. */
  walletId: string | null
  occurrence: string
  /** `done` once the occurrence is paid in full; `open` after a part payment. */
  status: LocalPlanned['status']
  /** What a settled occurrence still holds; empty after a part payment. */
  leftover: LeftoverReport
}

async function liveBill(id: string): Promise<LocalBill> {
  const bill = await db.bills.get(id)
  if (!bill || bill.deleted !== 0) throw new MoneyActionError('not_found')
  if (bill.closedAt !== null) throw new MoneyActionError('closed')
  return bill
}

const paymentsOf = async (bill: LocalBill) =>
  paymentRowsOf(
    bill.id,
    await db.plannedTransactions.where('billId').equals(bill.id).toArray(),
  )

/** The occurrence's planned payment row, generated now under its deterministic id if missing. */
async function paymentRow(
  bill: LocalBill,
  occurrence: string,
  existing: LocalPlanned | undefined,
): Promise<LocalPlanned> {
  if (existing) return existing
  const userId = useSessionStore.getState().user?.id
  if (!userId) throw new MoneyActionError('signed_out')
  const ts = new Date().toISOString()
  const row: LocalPlanned = {
    id: plannedIdFor(userId, 'bill', bill.id, 'payment', occurrence),
    origin: 'bill',
    role: 'payment',
    goalId: null,
    incomeStreamId: null,
    billId: bill.id,
    walletId: bill.walletId,
    name: bill.name,
    amount: bill.amount,
    currency: bill.currency,
    categoryId: bill.categoryId,
    occurrence,
    date: occurrence,
    status: 'open',
    pinned: false,
    review: false,
    note: null,
    createdAt: ts,
    updatedAt: ts,
    version: '',
    dirty: 1,
    deleted: 0,
  }
  await insertPlanned([row])
  return row
}

/**
 * The paying wallet's own leftover, as one more line: a settled occurrence still holding money
 * there (an earlier part payment came from elsewhere) would otherwise stay set aside for good.
 */
function withPayingWallet(
  report: LeftoverReport,
  bill: LocalBill,
  setAsides: ReadonlyArray<LocalSetAside>,
  payingWalletId: string | null,
  rates: RatesMap,
): LeftoverReport {
  if (!payingWalletId) return report
  const held = heldInWallet(
    setAsides,
    { billId: bill.id, occurrence: report.occurrence },
    payingWalletId,
  )
  if (held.length === 0) return report
  const currency = held[0].currency
  const amount = held.reduce(
    (sum, a) => sum + convertMinor(a.amount, a.currency, currency, rates),
    0,
  )
  return {
    ...report,
    lines: [
      ...report.lines,
      {
        walletId: payingWalletId,
        externalLabel: null,
        amount,
        currency,
        ids: held.map((a) => a.id),
      },
    ],
    total: report.total + convertMinor(amount, currency, bill.currency, rates),
  }
}

/**
 * After a payment landed: once it settles the occurrence, the bill's stored plan is rewritten
 * quietly (the occurrence's planned set-asides are no longer needed — an early payment would
 * otherwise leave the plan asking for them) and what the occurrence still holds is reported
 * for the leftover prompt. Until then that money is still waiting for the rest of the bill.
 */
async function afterPayment(
  bill: LocalBill,
  occurrence: string,
  payingWalletId: string | null,
): Promise<LeftoverReport> {
  const [after, rows, latest, rates] = await Promise.all([
    paymentsOf(bill),
    db.setAsides.where('billId').equals(bill.id).toArray(),
    db.bills.get(bill.id),
    currentRates(),
  ])
  const setAsides = rows.filter((a) => a.deleted === 0)
  const report = leftoverFor({
    bill: latest ?? bill,
    occurrence,
    payingWalletId,
    setAsides,
    payments: after,
    rates,
  })
  if (!(await replanSettledOccurrence(bill.id, occurrence)))
    return { ...report, lines: [], total: 0 }
  return withPayingWallet(report, bill, setAsides, payingWalletId, rates)
}

const requireWallet = (walletId: string | null): string => {
  if (!walletId) throw new MoneyActionError('no_wallet')
  return walletId
}

/**
 * Outside money paid it all, so no transaction settles the row: it closes on what was spent
 * outside (a varying bill takes that as its amount) and `nextDue` moves on.
 */
async function settleOutsideOnly(
  row: LocalPlanned,
  billId: string,
): Promise<LocalPlanned['status']> {
  await closeCovered([row.id])
  await settleVaryingRow(row.id)
  await syncBillNextDue(billId)
  return (await db.plannedTransactions.get(row.id))?.status ?? 'open'
}

/** How far back an earlier occurrence may be picked — a monthly bill's ten years. */
const EARLIEST_CYCLES = 120

/** A date the bill falls due on: from `nextDue` on, before it, or a row it already has. */
const onSchedule = (
  bill: LocalBill,
  payments: ReadonlyMap<string, LocalPlanned>,
  occurrence: string,
): boolean =>
  payments.has(occurrence) ||
  billOccurrences(bill, payments, occurrence).includes(occurrence) ||
  earlierOccurrences(bill, payments, EARLIEST_CYCLES).includes(occurrence)

export async function payBill(
  billId: string,
  input: PayBillInput = {},
): Promise<PayBillResult> {
  const bill = await liveBill(billId)
  const payments = await paymentsOf(bill)
  const occurrence = input.occurrence ?? firstOpenOccurrence(bill, payments)
  if (!onSchedule(bill, payments, occurrence))
    throw new MoneyActionError('bad_occurrence')
  const existing = payments.get(occurrence)
  if (existing?.status === 'done') throw new MoneyActionError('closed')
  const paidFor = { billId: bill.id, occurrence }
  const walletId = input.walletId ?? bill.walletId

  const row = await paymentRow(bill, occurrence, existing)
  const rates = await currentRates()
  const total =
    input.amount ?? Math.max(0, row.amount - (await settledNow(row)))
  const outside = input.useOutside
    ? await outsideCovers(paidFor, total, bill.currency, rates)
    : 0
  const fromWallet = outside > 0 ? total - outside : input.amount
  const payingWalletId =
    fromWallet === undefined || fromWallet > 0 ? requireWallet(walletId) : null

  await reopenToPay(row.id)
  if (outside > 0)
    await releaseOutsideForPayment(
      paidFor,
      {
        amount: total,
        currency: bill.currency,
        date: input.date ?? isoOf(new Date()),
      },
      rates,
    )
  let transactionId: string | null = null
  let status: LocalPlanned['status']
  if (payingWalletId) {
    const result = await confirmPlanned(row.id, {
      amount: fromWallet,
      walletId: payingWalletId,
      date: input.date,
      note: input.note,
    })
    transactionId = result.settlementId
    status = result.status
  } else status = await settleOutsideOnly(row, bill.id)
  // `nextDue` has moved on past it: this is a record of the past, and nothing more is owed.
  if (status === 'open' && occurrence < bill.nextDue) await closeRest(row.id)
  return {
    transactionId,
    walletId: payingWalletId,
    occurrence,
    status: occurrence < bill.nextDue ? 'done' : status,
    leftover: await afterPayment(bill, occurrence, payingWalletId),
  }
}

/** Not paying this occurrence: on any of its dates, whether or not a row exists yet. */
export async function skipOccurrence(
  billId: string,
  occurrence: string,
): Promise<void> {
  const bill = await liveBill(billId)
  const payments = await paymentsOf(bill)
  if (!onSchedule(bill, payments, occurrence))
    throw new MoneyActionError('bad_occurrence')
  const row = await paymentRow(bill, occurrence, payments.get(occurrence))
  await skipPlanned(row.id)
}

/**
 * This occurrence costs `amount` instead of what the bill says ("this month's electricity came
 * to SR 430"). The plan is rewritten quietly so the paydays before it cover the new figure.
 */
export async function setOccurrenceAmount(
  billId: string,
  occurrence: string,
  amount: number,
): Promise<void> {
  const bill = await liveBill(billId)
  const payments = await paymentsOf(bill)
  if (!onSchedule(bill, payments, occurrence))
    throw new MoneyActionError('bad_occurrence')
  const row = await paymentRow(bill, occurrence, payments.get(occurrence))
  await editPlannedAmount(row.id, amount)
  requestPlanRecalc(billOwner(bill.id), { quiet: true })
}

/** The planned payment row a bill payment written elsewhere settles. */
export type BillPaymentTarget = { plannedId: string; occurrence: string }

/**
 * The open payment row a payment recorded outside Pay now (the transaction dialog, QuickAdd)
 * settles: the row it was matched to while that is still this bill's and open, else the first
 * open occurrence's — made on the spot when the planner has not generated it.
 */
export async function billPaymentTarget(
  billId: string,
  plannedId: string | null,
): Promise<BillPaymentTarget> {
  const bill = await liveBill(billId)
  const matched = plannedId
    ? await db.plannedTransactions.get(plannedId)
    : undefined
  if (
    matched &&
    matched.deleted === 0 &&
    matched.billId === bill.id &&
    matched.role === 'payment' &&
    matched.status === 'open'
  )
    return { plannedId: matched.id, occurrence: matched.occurrence }
  const payments = await paymentsOf(bill)
  const occurrence = firstOpenOccurrence(bill, payments)
  const row = await paymentRow(bill, occurrence, payments.get(occurrence))
  return { plannedId: row.id, occurrence }
}

/**
 * What Pay now does after its transaction, for one already written with the row's
 * `plannedId`: release the occurrence's set-asides in the paying wallet, move `nextDue` on, and
 * — once the occurrence is settled — rewrite the plan and report what it still holds.
 */
export async function settleBillPayment(
  billId: string,
  occurrence: string,
  payment: {
    id: string
    walletId: string
    amount: number
    currency: CurrencyCode
    date: string
  },
): Promise<LeftoverReport> {
  const bill = await liveBill(billId)
  await releaseForPayment(
    { billId: bill.id, occurrence },
    payment,
    await currentRates(),
  )
  await settleVaryingRow((await paymentsOf(bill)).get(occurrence)?.id)
  await syncBillNextDue(bill.id)
  return afterPayment(bill, occurrence, payment.walletId)
}
