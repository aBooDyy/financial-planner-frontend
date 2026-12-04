import type {
  Category,
  CategoryWire,
  SpendClass,
  SpendClassWire,
} from '#/features/categories/api/types'
import {
  fromWireSpendClass,
  toCategory,
  toWireSpendClass,
} from '#/features/categories/api/types'
import type { TxType, TxTypeWire } from '#/features/transactions/api/types'
import { fromWireTxType, toWireTxType } from '#/features/transactions/api/types'

/**
 * A category in a plan. `id` set means it continues that existing category (same id, same
 * rows); null means it is new. `parentKey` names another item's `key`.
 */
export type PlanItem = {
  key: string
  id: string | null
  name: string
  type: TxType
  parentKey: string | null
  /** Blank on a subcategory: it takes its parent's. */
  color: string
  icon: string | null
  spendClass: SpendClass | null
  reason: string
}

/** Where one current category's rows go: the item it becomes or merges into. */
export type PlanMove = {
  categoryId: string
  version: string
  toKey: string
  reason: string
}

export type CategoryPlan = {
  summary: string
  notes: string[]
  categories: PlanItem[]
  mapping: PlanMove[]
}

export type AppliedPlan = {
  categories: Category[]
  /** Each plan `key` → the id its category has now. */
  ids: Record<string, string>
}

type PlanItemWire = {
  key: string
  id: string | null
  name: string
  type: TxTypeWire
  parent_key: string | null
  color: string
  icon: string | null
  spend_class: SpendClassWire | null
  reason: string
}

type PlanMoveWire = {
  category_id: string
  version: string
  to_key: string
  reason: string
}

export type CategoryPlanWire = {
  summary: string
  notes: string[]
  categories: PlanItemWire[]
  mapping: PlanMoveWire[]
}

export type ApplyPlanWire = Pick<CategoryPlanWire, 'categories' | 'mapping'>

export type AppliedPlanWire = {
  categories: CategoryWire[]
  ids: Record<string, string>
}

export const toCategoryPlan = (w: CategoryPlanWire): CategoryPlan => ({
  summary: w.summary,
  notes: w.notes,
  categories: w.categories.map((c) => ({
    key: c.key,
    id: c.id,
    name: c.name,
    type: fromWireTxType(c.type),
    parentKey: c.parent_key,
    color: c.color,
    icon: c.icon,
    spendClass: fromWireSpendClass(c.spend_class),
    reason: c.reason,
  })),
  mapping: w.mapping.map((m) => ({
    categoryId: m.category_id,
    version: m.version,
    toKey: m.to_key,
    reason: m.reason,
  })),
})

export const toApplyPlanWire = (plan: CategoryPlan): ApplyPlanWire => ({
  categories: plan.categories.map((c) => ({
    key: c.key,
    id: c.id,
    name: c.name.trim(),
    type: toWireTxType(c.type),
    parent_key: c.parentKey,
    color: c.color,
    icon: c.icon,
    spend_class: toWireSpendClass(c.spendClass),
    reason: c.reason,
  })),
  mapping: plan.mapping.map((m) => ({
    category_id: m.categoryId,
    version: m.version,
    to_key: m.toKey,
    reason: m.reason,
  })),
})

export const toAppliedPlan = (w: AppliedPlanWire): AppliedPlan => ({
  categories: w.categories.map(toCategory),
  ids: w.ids,
})
