import { useCallback } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '#/db/db'
import { useLedgerCounts } from '#/features/transactions/hooks/useLedgerCounts'

/** How many ledger entries, bills, income streams and planned items are filed under a row. */
export type FiledCounts = {
  txCount: number
  billCount: number
  incomeCount: number
  plannedCount: number
}

export type CountFiled = (ids: ReadonlyArray<string>) => FiledCounts

type Filed = { categoryId: string | null; deleted: number }

/** Live rows per category id — the leaf each row names. */
function tally(rows: ReadonlyArray<Filed> | undefined): Map<string, number> {
  const counts = new Map<string, number>()
  for (const r of rows ?? []) {
    if (r.deleted === 1 || r.categoryId === null) continue
    counts.set(r.categoryId, (counts.get(r.categoryId) ?? 0) + 1)
  }
  return counts
}

const sumOf = (counts: Map<string, number>, ids: ReadonlyArray<string>) =>
  ids.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0)

/** Live counts of what is filed under any of the given category ids, summed. */
export function useFiledCounts(): CountFiled {
  const tx = useLedgerCounts('category')
  const bills = useLiveQuery(() => db.bills.toArray())
  const streams = useLiveQuery(() => db.incomeStreams.toArray())
  const planned = useLiveQuery(() => db.plannedTransactions.toArray())

  return useCallback<CountFiled>(
    (ids) => {
      const bill = tally(bills)
      const income = tally(streams)
      const plan = tally(planned)
      return {
        txCount: sumOf(tx, ids),
        billCount: sumOf(bill, ids),
        incomeCount: sumOf(income, ids),
        plannedCount: sumOf(plan, ids),
      }
    },
    [tx, bills, streams, planned],
  )
}

export const filedTotal = (c: FiledCounts): number =>
  c.txCount + c.billCount + c.incomeCount + c.plannedCount
