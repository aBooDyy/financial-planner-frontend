import { useMemo } from 'react'
import { useCategoryCatalog } from '#/features/categories/hooks/useCategoryCatalog'
import {
  filedTotal,
  useFiledCounts,
} from '#/features/categories/hooks/useFiledCounts'
import type { CategoryPlan } from '#/features/category-plans/api/types'
import { buildPlanView } from '#/features/category-plans/data/planView'
import type { PlanView } from '#/features/category-plans/data/planView'
import type { CategoryCatalog } from '#/features/categories/data/catalog'

/** The proposal resolved against this device's catalog, with live counts of what moves. */
export function usePlanView(plan: CategoryPlan): {
  view: PlanView
  catalog: CategoryCatalog
} {
  const catalog = useCategoryCatalog()
  const countsOf = useFiledCounts()
  const view = useMemo(
    () => buildPlanView(plan, catalog, (id) => filedTotal(countsOf([id]))),
    [plan, catalog, countsOf],
  )
  return { view, catalog }
}
