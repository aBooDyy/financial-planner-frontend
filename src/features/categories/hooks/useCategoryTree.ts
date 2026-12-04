import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '#/db/db'
import type { TxType } from '#/features/transactions/api/types'
import type {
  ResolvedCategory,
  ResolvedSub,
} from '#/features/categories/data/catalog'
import { useCategoryCatalog } from './useCategoryCatalog'
import { useFiledCounts } from './useFiledCounts'
import type { FiledCounts } from './useFiledCounts'

export type CategoryTreeSub = ResolvedSub & FiledCounts

export type CategoryTreeNode = Omit<ResolvedCategory, 'subs'> &
  FiledCounts & {
    subs: CategoryTreeSub[]
  }

export type CategoryTree = {
  loading: boolean
  type: TxType
  setType: (type: TxType) => void
  categories: CategoryTreeNode[]
}

/**
 * The Settings list's view model: the catalog of one type, with live counts per row. A parent
 * counts every row filed under it or any of its children — the number a user deleting the
 * parent needs to see, since its delete takes the children too.
 */
export function useCategoryTree(initialType: TxType = 'spend'): CategoryTree {
  const [type, setType] = useState<TxType>(initialType)
  const catalog = useCategoryCatalog()
  const rows = useLiveQuery(() => db.categories.toArray())
  const countsOf = useFiledCounts()

  const categories = useMemo(
    () =>
      catalog.byType(type).map((c) => ({
        ...c,
        ...countsOf([c.id, ...c.subs.map((s) => s.id)]),
        subs: c.subs.map((s) => ({ ...s, ...countsOf([s.id]) })),
      })),
    [catalog, type, countsOf],
  )

  return { loading: rows === undefined, type, setType, categories }
}
