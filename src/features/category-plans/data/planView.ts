import type { CategoryCatalog } from '#/features/categories/data/catalog'
import type { MoveTarget } from '#/features/categories/data/moveTargets'
import type {
  CategoryPlan,
  PlanItem,
} from '#/features/category-plans/api/types'
import type { TxType } from '#/features/transactions/api/types'
import type { IconId } from '#/lib/icons/catalog.gen'
import { CATEGORY_ICON_FALLBACK, iconIdOr } from '#/lib/icons/fallbacks'
import { canDrop, itemOf, mergedInto } from './planEdits'

/** How many rows are filed under one category (its own id only, not its children's). */
export type EntriesOf = (categoryId: string) => number

/** What a current category becomes. `same` is kept with nothing changed. */
export type ChangeKind = 'same' | 'renamed' | 'moved' | 'merged'

export type PlanNode = {
  key: string
  name: string
  icon: IconId
  color: string
  isNew: boolean
  /** The current name, when the plan keeps the category under another. */
  renamedFrom: string | null
  /** Current categories that merge into this one. */
  mergedFrom: string[]
  /** Rows the merges bring in. */
  incoming: number
  reason: string
  canDrop: boolean
  children: PlanNode[]
}

export type PlanChange = {
  categoryId: string
  label: string
  icon: IconId
  color: string
  type: TxType
  kind: ChangeKind
  toKey: string
  /** Where it ends up, as the plan names it: "Food · Cafés". */
  toLabel: string
  entries: number
  reason: string
}

export type PlanView = {
  roots: Record<TxType, PlanNode[]>
  /** Every current category, in the current tree's order. */
  changes: PlanChange[]
  targets: Record<TxType, MoveTarget[]>
  stats: { added: number; merged: number; reshaped: number; moving: number }
}

const byType = <T>(make: () => T): Record<TxType, T> => ({
  spend: make(),
  income: make(),
})

/** The proposal as the review screen shows it, with names, icons and counts resolved. */
export function buildPlanView(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  entriesOf: EntriesOf,
): PlanView {
  const iconOf = (item: PlanItem): IconId => {
    const parent = item.parentKey ? itemOf(plan, item.parentKey) : undefined
    const inherited =
      item.id && catalog.has(item.id)
        ? catalog.get(item.id).icon
        : parent
          ? iconOf(parent)
          : CATEGORY_ICON_FALLBACK[item.type]
    return iconIdOr(item.icon, inherited)
  }
  const colorOf = (item: PlanItem): string => {
    if (item.color) return item.color
    const parent = item.parentKey ? itemOf(plan, item.parentKey) : undefined
    return parent ? colorOf(parent) : '#64748B'
  }
  const labelOf = (item: PlanItem): string => {
    const parent = item.parentKey ? itemOf(plan, item.parentKey) : undefined
    return parent ? `${parent.name} · ${item.name}` : item.name
  }

  const nodeOf = (item: PlanItem): PlanNode => {
    const merged = mergedInto(plan, item.key)
    const current =
      item.id && catalog.has(item.id) ? catalog.get(item.id) : null
    return {
      key: item.key,
      name: item.name,
      icon: iconOf(item),
      color: colorOf(item),
      isNew: item.id === null,
      renamedFrom:
        current && current.name !== item.name.trim() ? current.name : null,
      mergedFrom: merged.map((id) => catalog.labelOf(id)),
      incoming: merged.reduce((sum, id) => sum + entriesOf(id), 0),
      reason: item.reason,
      canDrop: canDrop(plan, item.key),
      children: plan.categories
        .filter((c) => c.parentKey === item.key)
        .map(nodeOf),
    }
  }

  const roots = byType<PlanNode[]>(() => [])
  const targets = byType<MoveTarget[]>(() => [])
  for (const item of plan.categories) {
    if (item.parentKey !== null) continue
    const node = nodeOf(item)
    roots[item.type].push(node)
    targets[item.type].push(targetOf(node, null, item.type))
    for (const child of node.children)
      targets[item.type].push(targetOf(child, node.name, item.type))
  }

  const changes = currentOrder(catalog).flatMap((id) => {
    const move = plan.mapping.find((m) => m.categoryId === id)
    const to = move ? itemOf(plan, move.toKey) : undefined
    if (!move || !to) return []
    const entry = catalog.get(id)
    return [
      {
        categoryId: id,
        label: catalog.labelOf(id),
        icon: entry.icon,
        color: entry.color,
        type: entry.type,
        kind: kindOf(plan, catalog, id, to),
        toKey: to.key,
        toLabel: labelOf(to),
        entries: entriesOf(id),
        reason: move.reason,
      },
    ]
  })

  const merged = changes.filter((c) => c.kind === 'merged')
  return {
    roots,
    changes,
    targets,
    stats: {
      added: plan.categories.filter((c) => c.id === null).length,
      merged: merged.length,
      reshaped: changes.filter(
        (c) => c.kind === 'renamed' || c.kind === 'moved',
      ).length,
      moving: merged.reduce((sum, c) => sum + c.entries, 0),
    },
  }
}

function kindOf(
  plan: CategoryPlan,
  catalog: CategoryCatalog,
  id: string,
  to: PlanItem,
): ChangeKind {
  if (to.id !== id) return 'merged'
  const parent = to.parentKey ? itemOf(plan, to.parentKey) : undefined
  const parentId = parent ? parent.id : null
  if (parent && parentId === null) return 'moved'
  if (parentId !== (catalog.parentOf(id)?.id ?? null)) return 'moved'
  return catalog.get(id).name !== to.name.trim() ? 'renamed' : 'same'
}

const currentOrder = (catalog: CategoryCatalog): string[] =>
  catalog.all.flatMap((c) => [c.id, ...c.subs.map((s) => s.id)])

const targetOf = (
  node: PlanNode,
  parentName: string | null,
  type: TxType,
): MoveTarget => ({
  id: node.key,
  name: node.name,
  label: parentName ? `${parentName} › ${node.name}` : node.name,
  parentName,
  type,
  color: node.color,
  icon: node.icon,
})
