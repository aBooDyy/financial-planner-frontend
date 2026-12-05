import type { LocalBalanceNode, LocalInboundImport } from '#/db/types'
import type { CategoryCatalog } from '#/features/categories/data/catalog'
import { DELETED_CATEGORY_ID } from '#/features/categories/data/catalog'
import { UNTOUCHED } from '#/features/transactions/data/countsLink'
import type { CountsChoice } from '#/features/transactions/data/countsLink'
import type { TxType } from '#/features/transactions/api/types'
import { startOfToday, ymd } from '#/features/transactions/data/planning'
import { composeNote } from './counterpartyNote'
import type { CurrencyCode } from '#/lib/currency'
import { minorToInputValue, parseAmountToMinor } from '#/lib/currency'

export type ReviewDraft = {
  type: TxType
  amount: string
  currency: CurrencyCode
  date: string
  /** The leaf filed under: a subcategory's id, else its root's. */
  categoryId: string
  /** The wallet the money left or arrived in; a transfer's "from". */
  walletId: string
  /** A move between the user's own wallets rather than a spend or income. */
  transfer: boolean
  toWalletId: string
  /** What arrived, typed in the destination wallet's currency when it differs. */
  toAmount: string
  merchant: string
  note: string
  /** The bill or goal a spend was pointed at in "Counts toward". */
  goalId: string | null
  billId: string | null
  counts: CountsChoice
}

/** What a transfer confirm sends; the amount left `fromWalletId` in its currency. */
export type TransferInput = {
  fromWalletId: string
  toWalletId: string
  toAmount?: number
  amount: number
  currency: CurrencyCode
  date: string
  note?: string
}

/** What confirm sends for one import; every value is the user's last word. */
export type ConfirmInput = {
  walletId: string
  categoryId: string
  type: TxType
  amount: number
  currency: CurrencyCode
  date: string
  merchant?: string
  note?: string
}

const pickWallet = (
  wallets: LocalBalanceNode[],
  suggested: string | null,
): LocalBalanceNode | null =>
  wallets.find((w) => w.id === suggested) ??
  (wallets.length > 0 ? wallets[0] : null)

/**
 * The categories to pre-select from, best first. A webhook's own suggestion leads — it may
 * be a category the payload named. An inbox's was fixed when the email was staged, so what
 * the merchant has been filed under since comes first.
 */
export function categoryCandidates(
  item: LocalInboundImport,
  merchantCategoryIds: string[],
): string[] {
  const staged = item.suggestedCategoryId ? [item.suggestedCategoryId] : []
  return item.source === 'webhook'
    ? [...staged, ...merchantCategoryIds]
    : [...merchantCategoryIds, ...staged]
}

/** What the source said, else the type of the category it would pre-select, else a spend. */
const initialType = (
  item: LocalInboundImport,
  candidates: string[],
  catalog: CategoryCatalog,
): TxType => {
  if (item.suggestedType) return item.suggestedType
  const known = candidates.find((id) => catalog.has(id))
  return known ? catalog.get(known).type : 'spend'
}

/**
 * A webhook's subject is a note its rule read off the payload; an email's subject is no note.
 * The other party the alert named follows, worded for the entry's direction.
 */
export const initialNote = (item: LocalInboundImport, type: TxType): string =>
  composeNote(item.source === 'webhook' ? item.subject : null, item, type)

/**
 * `patch`, plus the note re-worded for a new type while the note is still the one composed
 * for the old type, so "From:" turns to "To:" without overwriting what the user wrote.
 */
export function withRetypedNote(
  item: LocalInboundImport,
  draft: ReviewDraft,
  patch: Partial<ReviewDraft>,
): Partial<ReviewDraft> {
  if (!patch.type || patch.type === draft.type) return patch
  if (draft.note !== initialNote(item, draft.type)) return patch
  return { ...patch, note: initialNote(item, patch.type) }
}

/** The draft before any edit. Its category is left unchosen for `resolveDraft` to fill. */
export function initialDraft(
  item: LocalInboundImport,
  wallets: LocalBalanceNode[],
  catalog: CategoryCatalog,
  candidates: string[],
): ReviewDraft {
  const wallet = pickWallet(wallets, item.suggestedWalletId)
  const currency = item.currency ?? wallet?.currency ?? 'SAR'
  const type = initialType(item, candidates, catalog)
  return {
    type,
    amount: item.amount != null ? minorToInputValue(item.amount, currency) : '',
    currency,
    date: item.occurredOn ?? ymd(startOfToday()),
    categoryId: '',
    walletId: wallet?.id ?? '',
    transfer: false,
    toWalletId: '',
    toAmount: '',
    merchant: item.suggestedMerchant ?? '',
    note: initialNote(item, type),
    goalId: null,
    billId: null,
    counts: UNTOUCHED,
  }
}

/**
 * The draft as this device can honour it. The category is kept while the catalog holds it
 * under the draft's type, else the first candidate of that type, else the type's fallback;
 * the account while it is one of the loaded wallets, else the suggested one (a transfer's
 * sides may stay unpicked). Derived rather
 * than stored, so a suggestion naming rows Dexie has not delivered yet is applied once they
 * arrive, and a type switch re-points it.
 */
export function resolveDraft(
  raw: ReviewDraft,
  item: LocalInboundImport,
  wallets: LocalBalanceNode[],
  catalog: CategoryCatalog,
  candidates: string[],
): ReviewDraft {
  const fits = (id: string) => {
    const entry = catalog.get(id)
    return entry.id !== DELETED_CATEGORY_ID && entry.type === raw.type
  }
  const categoryId =
    [raw.categoryId, ...candidates].find(fits) ??
    catalog.fallbackFor(raw.type)?.id ??
    ''
  const held = (id: string) => wallets.some((w) => w.id === id)
  // A transfer's side may be left open for the user to pick.
  const walletId = held(raw.walletId)
    ? raw.walletId
    : raw.transfer && !raw.walletId
      ? ''
      : (pickWallet(wallets, item.suggestedWalletId)?.id ?? '')
  const toWalletId = held(raw.toWalletId) ? raw.toWalletId : ''
  return { ...raw, categoryId, walletId, toWalletId }
}

export type DraftState = {
  amountMissing: boolean
  currencyMissing: boolean
  /** The amount or currency still has to be filled in by hand. */
  needsDetails: boolean
  /** Everything confirm needs is there. */
  ready: boolean
}

export function draftState(
  draft: ReviewDraft,
  wallets: LocalBalanceNode[],
): DraftState {
  const minor = parseAmountToMinor(draft.amount, draft.currency)
  const amountMissing = minor == null || minor <= 0
  const currencyMissing = !draft.currency
  const needsDetails = amountMissing || currencyMissing
  const filed = draft.transfer
    ? transferProblem(draft, wallets) === null
    : !!draft.walletId && !!draft.categoryId
  return {
    amountMissing,
    currencyMissing,
    needsDetails,
    ready: !needsDetails && filed,
  }
}

export const SAME_WALLET = 'Pick two different wallets.'

/**
 * Why a transfer's sides can't be confirmed yet, or null. The amount left the "from"
 * wallet, so it has to be in that wallet's currency; a destination in another currency
 * needs what arrived there.
 */
export function transferProblem(
  draft: ReviewDraft,
  wallets: LocalBalanceNode[],
): string | null {
  const from = wallets.find((w) => w.id === draft.walletId)
  const to = wallets.find((w) => w.id === draft.toWalletId)
  if (!from || !to) return 'Choose both wallets.'
  if (from.id === to.id) return SAME_WALLET
  if (from.currency !== draft.currency)
    return `Move it from a ${draft.currency} wallet, or change the currency.`
  if (!to.currency || from.currency === to.currency) return null
  const received = parseAmountToMinor(draft.toAmount, to.currency)
  return received == null || received <= 0
    ? `Enter what arrived in ${to.currency}.`
    : null
}

/** The confirm call for a draft, or why it cannot be made yet. */
export function confirmInput(
  item: LocalInboundImport,
  draft: ReviewDraft,
): { input: ConfirmInput } | { problem: string } {
  const amount = parseAmountToMinor(draft.amount, draft.currency)
  if (amount == null || amount <= 0) return { problem: 'Enter the amount.' }
  if (!draft.walletId) return { problem: 'Choose an account for this entry.' }
  if (!draft.categoryId) return { problem: 'Choose a category for this entry.' }
  const merchant = draft.merchant.trim()
  const note = draft.note.trim()
  return {
    input: {
      walletId: draft.walletId,
      categoryId: draft.categoryId,
      type: draft.type,
      amount,
      currency: draft.currency,
      date: draft.date,
      // Only when edited — sending it again would re-count the merchant sighting.
      merchant:
        merchant && merchant !== (item.suggestedMerchant ?? '')
          ? merchant
          : undefined,
      note: note || undefined,
    },
  }
}

/** The transfer confirm call for a draft, or why it cannot be made yet. */
export function transferInput(
  draft: ReviewDraft,
  wallets: LocalBalanceNode[],
): { input: TransferInput } | { problem: string } {
  const amount = parseAmountToMinor(draft.amount, draft.currency)
  if (amount == null || amount <= 0) return { problem: 'Enter the amount.' }
  const problem = transferProblem(draft, wallets)
  if (problem) return { problem }
  const to = wallets.find((w) => w.id === draft.toWalletId)
  const note = draft.note.trim()
  return {
    input: {
      fromWalletId: draft.walletId,
      toWalletId: draft.toWalletId,
      toAmount:
        to?.currency && to.currency !== draft.currency
          ? (parseAmountToMinor(draft.toAmount, to.currency) ?? undefined)
          : undefined,
      amount,
      currency: draft.currency,
      date: draft.date,
      note: note || undefined,
    },
  }
}
