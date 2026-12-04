import { describe, expect, it } from 'vitest'
import { defaultCatalog } from '#/features/categories/__fixtures__/categories'
import {
  catId,
  identityPlan,
  mergeIntoNew,
  planItem,
} from '#/features/category-plans/__fixtures__/plans'
import { renameItem } from './planEdits'
import { buildPlanView } from './planView'

const catalog = defaultCatalog()
const dining = catId('dining')
const cafes = catId('cafes', 'dining')
const entries: Record<string, number> = { [dining]: 3, [cafes]: 2 }
const entriesOf = (id: string) => entries[id] ?? 0

describe('buildPlanView', () => {
  it('shows nothing changing for the identity plan', () => {
    const view = buildPlanView(identityPlan(catalog), catalog, entriesOf)

    expect(view.changes.every((c) => c.kind === 'same')).toBe(true)
    expect(view.stats).toEqual({ added: 0, merged: 0, reshaped: 0, moving: 0 })
    expect(view.roots.spend.map((n) => n.key)).toEqual(
      catalog.byType('spend').map((c) => c.id),
    )
  })

  it('counts what a merge moves and names where it comes from', () => {
    const plan = mergeIntoNew(
      identityPlan(catalog),
      catalog,
      [dining],
      planItem('food', { name: 'Food', icon: 'pizza' }),
    )

    const view = buildPlanView(plan, catalog, entriesOf)
    const food = view.roots.spend.find((n) => n.key === 'food')

    expect(food).toMatchObject({ isNew: true, icon: 'pizza', incoming: 5 })
    expect(food?.mergedFrom).toContain('Dining · Cafés')
    expect(view.changes.find((c) => c.categoryId === cafes)).toMatchObject({
      kind: 'merged',
      toLabel: 'Food',
      entries: 2,
    })
    expect(view.stats.moving).toBe(5)
    expect(view.targets.spend.some((t) => t.id === 'food')).toBe(true)
  })

  it('tells a rename and a move apart', () => {
    const base = renameItem(identityPlan(catalog), dining, 'Eating out')
    const plan = {
      ...base,
      categories: base.categories.map((c) =>
        c.id === cafes ? { ...c, parentKey: catId('groceries') } : c,
      ),
    }

    const view = buildPlanView(plan, catalog, entriesOf)
    const kind = (id: string) =>
      view.changes.find((c) => c.categoryId === id)?.kind

    expect(kind(dining)).toBe('renamed')
    expect(kind(cafes)).toBe('moved')
    expect(view.roots.spend.find((n) => n.key === dining)?.renamedFrom).toBe(
      'Dining',
    )
  })
})
