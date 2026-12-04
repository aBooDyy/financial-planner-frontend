import type { CategoryCatalog } from '#/features/categories/data/catalog'
import { isRequiredCategory } from '#/features/categories/data/required'
import type {
  CategoryPlan,
  PlanItem,
} from '#/features/category-plans/api/types'

/**
 * The edits a user can make to a proposal before applying it. Each is a pure function of the
 * plan, and each keeps it valid by the server's rules: every current category maps exactly
 * once, a category that continues an existing one is that one's target, two levels at most.
 */

/** A `retarget` choice: keep the category as its own instead of merging it. */
export const KEEP = 'keep'

/** Why a current category can't be sent somewhere else. */
export type RetargetBlock = 'required' | 'has_children' | 'has_sources'

export const itemOf = (plan: CategoryPlan, key: string): PlanItem | undefined =>
  plan.categories.find((c) => c.key === key)

/** The item that continues an existing category, if the plan keeps it. */
export const continuationOf = (
  plan: CategoryPlan,
  categoryId: string,
): PlanItem | undefined => plan.categories.find((c) => c.id === categoryId)

export const childrenOf = (plan: CategoryPlan, key: string): PlanItem[] =>
  plan.categories.filter((c) => c.parentKey === key)

/** The current categories whose rows go to `key`, other than the one it continues. */
export const mergedInto = (plan: CategoryPlan, key: string): string[] => {
  const own = itemOf(plan, key)?.id ?? null
  return plan.mapping
    .filter((m) => m.toKey === key && m.categoryId !== own)
    .map((m) => m.categoryId)
}

const withItem = (
  plan: CategoryPlan,
  key: string,
  patch: Partial<PlanItem>,
): CategoryPlan => ({
  ...plan,
  categories: plan.categories.map((c) =>
    c.key === key ? { ...c, ...patch } : c,
  ),
})

export const renameItem = (
  plan: CategoryPlan,
  key: string,
  name: string,
): CategoryPlan => withItem(plan, key, { name })

export const setItemIcon = (
  plan: CategoryPlan,
  key: string,
  icon: string,
): CategoryPlan => withItem(plan, key, { icon })

/**
 * Why `categoryId` can't stop being its own category. Merging a kept category away removes
 * the item that continues it, which is only possible while nothing else hangs off that item.
 */
export function retargetBlock(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  categoryId: string,
): RetargetBlock | null {
  const own = continuationOf(plan, categoryId)
  if (!own) return null
  if (catalog.has(categoryId) && isRequiredCategory(catalog.get(categoryId)))
    return 'required'
  if (childrenOf(plan, own.key).length > 0) return 'has_children'
  if (mergedInto(plan, own.key).length > 0) return 'has_sources'
  return null
}

/** Send a current category's rows to another item, or (`KEEP`) keep it as its own. */
export function retarget(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  categoryId: string,
  target: string,
): CategoryPlan {
  const own = continuationOf(plan, categoryId)
  if (target === KEEP) return own ? plan : keep(plan, catalog, categoryId)
  if (own?.key === target) return plan
  if (own && retargetBlock(plan, catalog, categoryId) !== null) return plan
  return {
    ...plan,
    categories: own
      ? plan.categories.filter((c) => c.key !== own.key)
      : plan.categories,
    mapping: plan.mapping.map((m) =>
      m.categoryId === categoryId ? { ...m, toKey: target } : m,
    ),
  }
}

/**
 * Keep a category the proposal merged away: it continues as itself, under its old parent when
 * the plan keeps that parent as a category, else at the top level.
 */
function keep(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  categoryId: string,
): CategoryPlan {
  const entry = catalog.get(categoryId)
  const parentId = catalog.parentOf(categoryId)?.id ?? null
  const parent = parentId ? continuationOf(plan, parentId) : undefined
  const parentKey = parent && parent.parentKey === null ? parent.key : null
  const item: PlanItem = {
    key: freeKey(plan, `keep-${categoryId}`),
    id: categoryId,
    name: entry.name,
    type: entry.type,
    parentKey,
    color: parentKey ? '' : entry.color,
    icon: entry.icon,
    spendClass: entry.spendClass,
    reason: '',
  }
  return {
    ...plan,
    categories: [...plan.categories, item],
    mapping: plan.mapping.map((m) =>
      m.categoryId === categoryId ? { ...m, toKey: item.key } : m,
    ),
  }
}

function freeKey(plan: CategoryPlan, base: string): string {
  const taken = new Set(plan.categories.map((c) => c.key))
  let key = base
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`
  return key
}

/** A new category can be dropped while nothing moves into it and nothing sits under it. */
export const canDrop = (plan: CategoryPlan, key: string): boolean => {
  const item = itemOf(plan, key)
  return (
    item !== undefined &&
    item.id === null &&
    childrenOf(plan, key).length === 0 &&
    !plan.mapping.some((m) => m.toKey === key)
  )
}

export const dropItem = (plan: CategoryPlan, key: string): CategoryPlan =>
  canDrop(plan, key)
    ? { ...plan, categories: plan.categories.filter((c) => c.key !== key) }
    : plan

/** Every name filled in — the one thing an edit can leave the plan short of. */
export const blankNames = (plan: CategoryPlan): string[] =>
  plan.categories.filter((c) => c.name.trim() === '').map((c) => c.key)
