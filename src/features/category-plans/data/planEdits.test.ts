import { describe, expect, it } from 'vitest'
import { defaultCatalog } from '#/features/categories/__fixtures__/categories'
import {
  catId,
  identityPlan,
  mergeIntoNew,
  planItem,
} from '#/features/category-plans/__fixtures__/plans'
import {
  KEEP,
  blankNames,
  canDrop,
  continuationOf,
  dropItem,
  renameItem,
  retarget,
  retargetBlock,
  setItemIcon,
} from './planEdits'

const catalog = defaultCatalog()
const dining = catId('dining')
const cafes = catId('cafes', 'dining')
const groceries = catId('groceries')
const supermarket = catId('supermarket', 'groceries')

const food = planItem('food', { name: 'Food' })
const merged = () =>
  mergeIntoNew(identityPlan(catalog), catalog, [dining], food)

const targetOf = (plan: ReturnType<typeof merged>, id: string) =>
  plan.mapping.find((m) => m.categoryId === id)?.toKey

describe('renaming and re-iconing', () => {
  it('changes only the item named', () => {
    const plan = setItemIcon(
      renameItem(merged(), 'food', 'Eating'),
      'food',
      'pizza',
    )
    expect(plan.categories.find((c) => c.key === 'food')).toMatchObject({
      name: 'Eating',
      icon: 'pizza',
    })
    expect(blankNames(renameItem(plan, 'food', '  '))).toEqual(['food'])
  })
})

describe('keeping a category the proposal merged away', () => {
  it('continues it under its old parent when the plan keeps that parent', () => {
    const base = identityPlan(catalog)
    const plan = retarget(
      {
        ...base,
        categories: base.categories.filter((c) => c.id !== cafes),
        mapping: base.mapping.map((m) =>
          m.categoryId === cafes ? { ...m, toKey: dining } : m,
        ),
      },
      catalog,
      cafes,
      KEEP,
    )

    const kept = continuationOf(plan, cafes)
    expect(kept).toMatchObject({ parentKey: dining, color: '', name: 'Cafés' })
    expect(targetOf(plan, cafes)).toBe(kept?.key)
  })

  it('puts it at the top level when its old parent is merged too', () => {
    const plan = retarget(merged(), catalog, cafes, KEEP)

    const kept = continuationOf(plan, cafes)
    expect(kept?.parentKey).toBeNull()
    expect(kept?.color).toBe(catalog.get(cafes).color)
    expect(targetOf(plan, cafes)).toBe(kept?.key)
  })
})

describe('merging a kept category into another', () => {
  it('drops the item that continued it and repoints its rows', () => {
    const plan = retarget(merged(), catalog, supermarket, 'food')
    expect(continuationOf(plan, supermarket)).toBeUndefined()
    expect(targetOf(plan, supermarket)).toBe('food')
  })

  it('is refused while the kept item still has subcategories', () => {
    const plan = identityPlan(catalog)
    expect(retargetBlock(plan, catalog, groceries)).toBe('has_children')
    expect(retarget(plan, catalog, groceries, dining)).toBe(plan)
  })

  it('is refused while other categories merge into it', () => {
    const base = identityPlan(catalog)
    const subs = new Set(catalog.subsOf(groceries).map((s) => s.id))
    const plan = {
      ...base,
      categories: base.categories.filter((c) => !subs.has(c.id ?? '')),
      mapping: base.mapping.map((m) =>
        subs.has(m.categoryId) ? { ...m, toKey: groceries } : m,
      ),
    }
    expect(retargetBlock(plan, catalog, groceries)).toBe('has_sources')
  })

  it('never lets a required root go', () => {
    expect(retargetBlock(merged(), catalog, catId('other'))).toBe('required')
  })
})

describe('dropping a new category', () => {
  it('is only possible once nothing moves into it', () => {
    const plan = merged()
    expect(canDrop(plan, 'food')).toBe(false)
    expect(canDrop(plan, dining)).toBe(false)

    const extra = {
      ...plan,
      categories: [...plan.categories, planItem('spare')],
    }
    expect(canDrop(extra, 'spare')).toBe(true)
    expect(dropItem(extra, 'spare').categories).toHaveLength(
      plan.categories.length,
    )
  })
})
