/**
 * A payment releases set-asides **only in the wallet it was paid from** (03 §5): the owner's
 * live set-asides in that wallet — for a bill, those of the occurrence paid — oldest first, up
 * to the amount paid. Anything the payment needs beyond them comes out of the wallet's free
 * money; set-asides in other wallets are left for the user to decide on (`leftoverFor`).
 *
 * Money held outside can pay too, when the user says so: those rows are released the same way,
 * marked `spentOutside`, with no transaction — they are the payment.
 */
import { db } from '#/db/db'
import type { LocalSetAside } from '#/db/types'
import { convertMinor } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'
import type { RatesMap } from '#/lib/config/rates'
import { releaseSetAsides } from './batches'
import type { SetAsidePart } from './batches'
import { isLiveSetAside } from './totals'

/** What a payment was for: a goal, or one occurrence of a bill. */
export type PaidFor =
  | { goalId: string }
  | { billId: string; occurrence: string }

const oldestFirst = (a: LocalSetAside, b: LocalSetAside): number =>
  a.date.localeCompare(b.date) ||
  a.createdAt.localeCompare(b.createdAt) ||
  a.id.localeCompare(b.id)

const isFor = (a: LocalSetAside, paidFor: PaidFor): boolean =>
  'goalId' in paidFor
    ? a.goalId === paidFor.goalId
    : a.billId === paidFor.billId && a.occurrence === paidFor.occurrence

/** The owner's live set-asides in `walletId` — for a bill, of that occurrence — oldest first. */
export function heldInWallet(
  setAsides: ReadonlyArray<LocalSetAside>,
  paidFor: PaidFor,
  walletId: string,
): LocalSetAside[] {
  return setAsides
    .filter(
      (a) =>
        isLiveSetAside(a) &&
        a.source === 'wallet' &&
        a.walletId === walletId &&
        isFor(a, paidFor),
    )
    .sort(oldestFirst)
}

/** The owner's live set-asides held outside the wallets — for a bill, of that occurrence — oldest first. */
export function heldOutside(
  setAsides: ReadonlyArray<LocalSetAside>,
  paidFor: PaidFor,
): LocalSetAside[] {
  return setAsides
    .filter(
      (a) => isLiveSetAside(a) && a.source === 'outside' && isFor(a, paidFor),
    )
    .sort(oldestFirst)
}

type Cover = {
  parts: SetAsidePart[]
  /** What the parts come to, in the asked currency. */
  used: number
}

/** Rows in order, covering up to `amount` (in `currency`): whole rows, the last one in part. */
function cover(
  rows: ReadonlyArray<LocalSetAside>,
  amount: number,
  currency: CurrencyCode,
  rates: RatesMap,
): Cover {
  const parts: SetAsidePart[] = []
  let left = amount
  for (const row of rows) {
    if (left <= 0) break
    const whole = convertMinor(row.amount, row.currency, currency, rates)
    if (whole <= left) {
      parts.push({ id: row.id })
      left -= whole
      continue
    }
    const part = convertMinor(left, currency, row.currency, rates)
    if (part > 0) parts.push({ id: row.id, amount: Math.min(part, row.amount) })
    left = 0
  }
  return { parts, used: amount - Math.max(0, left) }
}

/**
 * The parts a payment of `amount` (in `currency`) from `walletId` releases: whole rows oldest
 * first, the last one in part when the payment ends inside it.
 */
export function releasesForPayment(
  setAsides: ReadonlyArray<LocalSetAside>,
  paidFor: PaidFor,
  walletId: string,
  amount: number,
  currency: CurrencyCode,
  rates: RatesMap,
): SetAsidePart[] {
  return cover(
    heldInWallet(setAsides, paidFor, walletId),
    amount,
    currency,
    rates,
  ).parts
}

/** The parts of outside money that pay up to `amount` (in `currency`), and what they come to. */
export function outsideForPayment(
  setAsides: ReadonlyArray<LocalSetAside>,
  paidFor: PaidFor,
  amount: number,
  currency: CurrencyCode,
  rates: RatesMap,
): Cover {
  return cover(heldOutside(setAsides, paidFor), amount, currency, rates)
}

const ownedBy = (paidFor: PaidFor): Promise<LocalSetAside[]> =>
  'goalId' in paidFor
    ? db.setAsides.where('goalId').equals(paidFor.goalId).toArray()
    : db.setAsides.where('billId').equals(paidFor.billId).toArray()

/**
 * Release what a payment used, as one batch carrying the payment's id. Returns the parts
 * released (none when the wallet held nothing for it).
 */
export async function releaseForPayment(
  paidFor: PaidFor,
  payment: {
    id: string
    walletId: string
    amount: number
    currency: CurrencyCode
    date: string
  },
  rates: RatesMap,
): Promise<SetAsidePart[]> {
  const parts = releasesForPayment(
    await ownedBy(paidFor),
    paidFor,
    payment.walletId,
    payment.amount,
    payment.currency,
    rates,
  )
  await releaseSetAsides(parts, {
    releasedAt: payment.date,
    releasedById: payment.id,
  })
  return parts
}

/**
 * Pay with money held outside: up to `amount` (in `currency`), oldest first, released as one
 * batch marked `spentOutside`. Returns what it covered, in `currency` (0 when nothing is held).
 */
export async function releaseOutsideForPayment(
  paidFor: PaidFor,
  payment: { amount: number; currency: CurrencyCode; date: string },
  rates: RatesMap,
): Promise<number> {
  const { parts, used } = outsideForPayment(
    await ownedBy(paidFor),
    paidFor,
    payment.amount,
    payment.currency,
    rates,
  )
  await releaseSetAsides(parts, {
    releasedAt: payment.date,
    spentOutside: true,
  })
  return used
}

/** What the owner's money held outside would cover of `amount` (in `currency`). */
export async function outsideCovers(
  paidFor: PaidFor,
  amount: number,
  currency: CurrencyCode,
  rates: RatesMap,
): Promise<number> {
  return outsideForPayment(
    await ownedBy(paidFor),
    paidFor,
    amount,
    currency,
    rates,
  ).used
}

/** All of the owner's money held outside was spent on it ("I spent it", outside too). */
export async function spendAllOutside(
  paidFor: PaidFor,
  date: string,
): Promise<void> {
  await releaseSetAsides(
    heldOutside(await ownedBy(paidFor), paidFor).map((a) => ({ id: a.id })),
    { releasedAt: date, spentOutside: true },
  )
}
