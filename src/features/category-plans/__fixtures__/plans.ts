import { catId } from '#/features/categories/__fixtures__/categories'
import type { CategoryCatalog } from '#/features/categories/data/catalog'
import type {
  CategoryPlan,
  PlanItem,
} from '#/features/category-plans/api/types'

/** A plan item that continues `id` (or is new when `id` is null). */
export const planItem = (
  key: string,
  over: Partial<PlanItem> = {},
): PlanItem => ({
  key,
  id: null,
  name: key,
  type: 'spend',
  parentKey: null,
  color: '#1F9D6B',
  icon: null,
  spendClass: null,
  reason: '',
  ...over,
})

/**
 * The plan that changes nothing: every category continues as itself, keyed by its id. Tests
 * edit a copy of it into the proposal they need.
 */
export function identityPlan(catalog: CategoryCatalog): CategoryPlan {
  const categories: PlanItem[] = catalog.all.flatMap((root) => [
    planItem(root.id, {
      id: root.id,
      name: root.name,
      type: root.type,
      color: root.color,
      icon: root.icon,
      spendClass: root.spendClass,
    }),
    ...root.subs.map((s) =>
      planItem(s.id, {
        id: s.id,
        name: s.name,
        type: root.type,
        parentKey: root.id,
        color: '',
        icon: s.icon,
      }),
    ),
  ])
  return {
    summary: 'Nothing to change.',
    notes: [],
    categories,
    mapping: categories.map((c) => ({
      categoryId: c.id as string,
      version: 'v1',
      toKey: c.key,
      reason: '',
    })),
  }
}

/** Merge `from` (and its subcategories, which must go with it) into a new `into` root. */
export function mergeIntoNew(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  from: ReadonlyArray<string>,
  into: PlanItem,
): CategoryPlan {
  const gone = new Set(
    from.flatMap((id) => [id, ...catalog.subsOf(id).map((s) => s.id)]),
  )
  return {
    ...plan,
    categories: [...plan.categories.filter((c) => !gone.has(c.id ?? '')), into],
    mapping: plan.mapping.map((m) =>
      gone.has(m.categoryId) ? { ...m, toKey: into.key } : m,
    ),
  }
}

export { catId }
