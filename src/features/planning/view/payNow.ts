/**
 * Pay now's effect line (03 §5): what is paid with money held outside (when asked), what leaves
 * the paying wallet, and how much of that the occurrence's own set-asides in it cover. Pure.
 */
import type { LocalSetAside } from '#/db/types'
import type { HeldLine } from '#/features/planning/data/status'
import { isLiveSetAside } from '#/features/setAsides/data/totals'
import { convertMinor } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'
import type { RatesMap } from '#/lib/config/rates'
import { money } from './format'

/** What the occurrence holds in `walletId`, in the bill's currency. */
export function heldInWallet(args: {
  billId: string
  occurrence: string
  walletId: string
  setAsides: ReadonlyArray<LocalSetAside>
  currency: CurrencyCode
  rates: RatesMap
}): number {
  return args.setAsides
    .filter(
      (a) =>
        isLiveSetAside(a) &&
        a.billId === args.billId &&
        a.occurrence === args.occurrence &&
        a.source === 'wallet' &&
        a.walletId === args.walletId,
    )
    .reduce(
      (sum, a) =>
        sum + convertMinor(a.amount, a.currency, args.currency, args.rates),
      0,
    )
}

/** What the occurrence holds outside the wallets, in the bill's currency, and where. */
export function heldOutside(args: {
  billId: string
  occurrence: string
  setAsides: ReadonlyArray<LocalSetAside>
  currency: CurrencyCode
  rates: RatesMap
}): { amount: number; labels: string[] } {
  const rows = args.setAsides.filter(
    (a) =>
      isLiveSetAside(a) &&
      a.billId === args.billId &&
      a.occurrence === args.occurrence &&
      a.source === 'outside',
  )
  return {
    amount: rows.reduce(
      (sum, a) =>
        sum + convertMinor(a.amount, a.currency, args.currency, args.rates),
      0,
    ),
    labels: [
      ...new Set(rows.map((a) => a.externalLabel ?? 'Outside your wallets')),
    ],
  }
}

/** The part of an owner's held lines that sits outside the wallets, and where. */
export function outsideOfHeld(heldIn: ReadonlyArray<HeldLine>): {
  amount: number
  labels: string[]
} {
  const lines = heldIn.filter((h) => h.walletId === null && h.amount > 0)
  return {
    amount: lines.reduce((sum, h) => sum + h.amount, 0),
    labels: lines.map((h) => h.externalLabel ?? 'Outside your wallets'),
  }
}

/**
 * "SR 2,400 leaves Main bank." and where it comes from. `outside` is what money held outside
 * pays first (0 when not used).
 */
export function payEffect(args: {
  amount: number
  held: number
  outside?: number
  walletName: string
  currency: CurrencyCode
}): [string, string] {
  const { held, walletName, currency } = args
  const outside = Math.min(args.outside ?? 0, args.amount)
  const amount = args.amount - outside
  if (outside > 0 && amount <= 0)
    return [
      `${money(outside, currency)} is paid with money held outside.`,
      'Nothing leaves your wallets.',
    ]
  const first =
    outside > 0
      ? `${money(outside, currency)} is paid with money held outside; ${money(amount, currency)} leaves ${walletName}.`
      : `${money(amount, currency)} leaves ${walletName}.`
  if (held <= 0)
    return [first, 'Nothing was set aside there, so it comes from free money.']
  if (held >= amount)
    return [
      first,
      held > amount
        ? `It comes from what you set aside; ${money(held - amount, currency)} stays set aside.`
        : 'It all comes from what you set aside.',
    ]
  return [
    first,
    `${money(held, currency)} comes from what you set aside, ${money(amount - held, currency)} from free money.`,
  ]
}
