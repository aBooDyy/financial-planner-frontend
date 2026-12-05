import { useEffect, useRef, useState } from 'react'
import type { LocalBalanceNode, LocalInboundImport } from '#/db/types'
import type { CategoryCatalog } from '#/features/categories/data/catalog'
import {
  displayName,
  firstEmpty,
} from '#/features/inbound-imports/data/bodyReads'
import type {
  ReadField,
  ReadValues,
} from '#/features/inbound-imports/data/bodyReads'
import {
  confirmImport,
  confirmImportTransfer,
  dismissImport,
  linkConfirmed,
} from '#/features/inbound-imports/data/mutations'
import { readPick } from '#/features/inbound-imports/data/pickValues'
import {
  categoryCandidates,
  confirmInput,
  draftState,
  initialDraft,
  resolveDraft,
  transferInput,
  withRetypedNote,
} from '#/features/inbound-imports/data/reviewDraft'
import type {
  DraftState,
  ReviewDraft,
} from '#/features/inbound-imports/data/reviewDraft'
import { remainderOf, usePlannedData } from '#/features/planned'
import type { TxType } from '#/features/transactions/api/types'
import { resolveCountsLink } from '#/features/transactions/data/countsLink'
import type {
  CountsChoice,
  CountsWorld,
} from '#/features/transactions/data/countsLink'
import type { SpendTarget } from '#/features/transactions/hooks/useTxEditor'
import { useLeftoverPromptStore } from '#/features/transactions/stores/leftoverPrompt'
import { messageForApiError } from '#/lib/errorMessages'
import { useHeldBatch } from './useHeldBatch'
import type { HeldBatch } from './useHeldBatch'
import { useMerchantCategories } from './useMerchantCategories'

const NOTICE_MS = 3000

export type QueueToast = { message: string; undo: boolean }

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

const valuesOf = (draft: ReviewDraft): ReadValues => ({
  amount: draft.amount,
  currency: draft.currency,
  merchant: draft.merchant,
})

/**
 * The review queue, one import at a time. Every import's edits live here rather than in its
 * card, so paging keeps them and Confirm all posts what each card would — including the bill
 * or payday a card links to. Ignoring is held for an Undo; confirming is final.
 */
export function useReviewQueue(
  imports: LocalInboundImport[],
  wallets: LocalBalanceNode[],
  catalog: CategoryCatalog,
) {
  const [edits, setEdits] = useState<Record<string, Partial<ReviewDraft>>>({})
  const [picked, setPicked] = useState<Record<string, ReadField>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [index, setIndex] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [heldMessage, setHeldMessage] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef(imports)
  useEffect(() => {
    latest.current = imports
  })
  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    },
    [],
  )

  const setError = (id: string, message: string | null) =>
    setErrors(({ [id]: _gone, ...rest }) =>
      message ? { ...rest, [id]: message } : rest,
    )

  const sendBatch = async ({ ids }: HeldBatch) => {
    for (const id of ids) {
      const item = latest.current.find((i) => i.id === id)
      if (!item) continue
      try {
        await dismissImport(item)
      } catch (err) {
        setError(id, messageForApiError(err))
      }
    }
  }
  const batch = useHeldBatch(sendBatch)
  const merchantCategories = useMerchantCategories(imports, catalog)
  const showLeftover = useLeftoverPromptStore((s) => s.show)
  const planned = usePlannedData()
  const world: CountsWorld = {
    planned: planned.inputs.planned,
    remainderOf: (p) =>
      remainderOf(p, planned.state.index, planned.inputs.rates),
    rates: planned.inputs.rates,
  }

  const showNotice = (message: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS)
  }

  const merchantOf = (item: LocalInboundImport) =>
    item.merchantId ? (merchantCategories.get(item.merchantId) ?? null) : null

  const draftOf = (item: LocalInboundImport): ReviewDraft => {
    const candidates = categoryCandidates(
      item,
      merchantOf(item)?.categoryIds ?? [],
    )
    return resolveDraft(
      {
        ...initialDraft(item, wallets, catalog, candidates),
        ...edits[item.id],
      },
      item,
      wallets,
      catalog,
      candidates,
    )
  }

  const countsOf = (draft: ReviewDraft) =>
    resolveCountsLink(
      {
        type: draft.type,
        isNew: true,
        goalId: draft.goalId,
        billId: draft.billId,
        plannedId: null,
        amount: draft.amount,
        currency: draft.currency,
        date: draft.date,
      },
      draft.counts,
      world,
    )

  const visible = imports.filter((i) => !batch.hidden.has(i.id))
  const count = visible.length
  const at = count ? ((index % count) + count) % count : 0
  const current = count ? visible[at] : null
  const states = new Map<string, DraftState>(
    visible.map((i) => [i.id, draftState(draftOf(i), wallets)]),
  )
  const needsCount = visible.filter(
    (i) => states.get(i.id)?.needsDetails,
  ).length
  const readyItems = visible.filter((i) => states.get(i.id)?.ready)

  const edit = (id: string, patch: Partial<ReviewDraft>) => {
    setEdits((all) => ({ ...all, [id]: { ...all[id], ...patch } }))
    setError(id, null)
  }

  const hold = (ids: string[], message: string) => {
    batch.hold({ ids })
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(null)
    setHeldMessage(message)
  }

  const post = async (item: LocalInboundImport): Promise<boolean> => {
    const draft = draftOf(item)
    return draft.transfer ? postTransfer(item, draft) : postEntry(item, draft)
  }

  const settle = async (
    item: LocalInboundImport,
    send: () => Promise<string>,
  ): Promise<string | null> => {
    try {
      const id = await send()
      setEdits(({ [item.id]: _done, ...rest }) => rest)
      return id
    } catch (err) {
      setError(item.id, messageForApiError(err))
      return null
    }
  }

  const postEntry = async (
    item: LocalInboundImport,
    draft: ReviewDraft,
  ): Promise<boolean> => {
    const answer = confirmInput(item, draft)
    if ('problem' in answer) {
      setError(item.id, answer.problem)
      return false
    }
    const transactionId = await settle(item, () =>
      confirmImport(item, answer.input),
    )
    if (!transactionId) return false
    showLeftover(await linkConfirmed(transactionId, countsOf(draft).link))
    return true
  }

  const postTransfer = async (
    item: LocalInboundImport,
    draft: ReviewDraft,
  ): Promise<boolean> => {
    const answer = transferInput(draft, wallets)
    if ('problem' in answer) {
      setError(item.id, answer.problem)
      return false
    }
    return (
      (await settle(item, () => confirmImportTransfer(item, answer.input))) !==
      null
    )
  }

  const card = current ? cardFor(current) : null

  function cardFor(item: LocalInboundImport) {
    const draft = draftOf(item)
    const values = valuesOf(draft)
    const target = picked[item.id] ?? firstEmpty(values)
    return {
      item,
      draft,
      merchant: merchantOf(item),
      ...draftState(draft, wallets),
      target,
      error: errors[item.id] ?? null,
      setTarget: (field: ReadField) =>
        setPicked((all) => ({ ...all, [item.id]: field })),
      setField: <TKey extends keyof ReviewDraft>(
        key: TKey,
        value: ReviewDraft[TKey],
      ) => edit(item.id, { [key]: value }),
      setType: (type: TxType) =>
        edit(item.id, withRetypedNote(item, draft, { type, transfer: false })),
      /** The import's wallet is the side the money left, or for income the side it reached. */
      setTransfer: () =>
        edit(
          item.id,
          draft.type === 'income'
            ? { transfer: true, walletId: '', toWalletId: draft.walletId }
            : { transfer: true },
        ),
      swapWallets: () =>
        edit(item.id, {
          walletId: draft.toWalletId,
          toWalletId: draft.walletId,
        }),
      setCounts: (counts: CountsChoice) => edit(item.id, { counts }),
      /** A spend's pick in "Counts toward" is filed as its bill or goal. */
      setSpendTarget: (spendTarget: SpendTarget) =>
        edit(item.id, {
          goalId: spendTarget?.kind === 'goal' ? spendTarget.id : null,
          billId: spendTarget?.kind === 'bill' ? spendTarget.id : null,
        }),
      /** A suggested category brings its own type with it. */
      pickCategory: (categoryId: string) =>
        edit(
          item.id,
          withRetypedNote(item, draft, {
            categoryId,
            type: catalog.get(categoryId).type,
          }),
        ),
      /** Fill `field` from text tapped in the body, then move on to what is still empty. */
      use: (field: ReadField, text: string) => {
        const read = readPick(field, { value: text, text }, draft.currency)
        if (!read) {
          setError(item.id, `“${text.trim()}” doesn’t read as ${NOUN[field]}.`)
          return
        }
        const patch: Partial<ReviewDraft> =
          field === 'merchant'
            ? { merchant: displayName(read.merchant ?? text) }
            : read
        edit(item.id, patch)
        setPicked(({ [item.id]: _was, ...rest }) => rest)
      },
      confirm: async () => {
        setBusy(true)
        if (await post(item)) showNotice('Added to your ledger')
        setBusy(false)
      },
      ignore: () => hold([item.id], 'Import ignored'),
    }
  }

  const toast: QueueToast | null = batch.held
    ? { message: heldMessage, undo: true }
    : notice
      ? { message: notice, undo: false }
      : null

  return {
    count,
    position: at,
    card,
    busy,
    needsCount,
    readyCount: readyItems.length,
    toast,
    prev: () => setIndex(at - 1),
    next: () => setIndex(at + 1),
    undo: batch.undo,
    ignoreAll: () =>
      hold(
        visible.map((i) => i.id),
        `${plural(count, 'import')} ignored`,
      ),
    confirmAll: async () => {
      setBusy(true)
      let added = 0
      for (const item of readyItems) if (await post(item)) added += 1
      setBusy(false)
      const failed = readyItems.length - added
      showNotice(
        failed
          ? `${added} added · ${failed} couldn’t be added`
          : `${added} added to your ledger`,
      )
    },
  }
}

const NOUN: Record<ReadField, string> = {
  amount: 'an amount',
  currency: 'a currency code',
  merchant: 'a merchant',
}

export type ReviewQueue = ReturnType<typeof useReviewQueue>
export type ReviewCard = NonNullable<ReviewQueue['card']>
