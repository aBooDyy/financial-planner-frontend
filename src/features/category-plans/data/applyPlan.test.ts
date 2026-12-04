import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '#/db/db'
import type { LocalBudget, LocalTransaction } from '#/db/types'
import type { Category } from '#/features/categories/api/types'
import { categoryRow } from '#/features/categories/__fixtures__/categories'
import { planItem } from '#/features/category-plans/__fixtures__/plans'
import type { CategoryPlan } from '#/features/category-plans/api/types'

const api = vi.hoisted(() => ({ propose: vi.fn(), apply: vi.fn() }))
vi.mock('#/features/category-plans/api/categoryPlansApi', () => ({
  categoryPlansApi: api,
}))

const sync = vi.hoisted(() => ({ flushOutbox: vi.fn(), pullAll: vi.fn() }))
vi.mock('#/db/sync', () => sync)

const watermarks = vi.hoisted(() => ({ clearWatermark: vi.fn() }))
vi.mock('#/db/watermarks', () => watermarks)

const { applyPlan, proposePlan } = await import('./applyPlan')

const STAMP = '2026-06-12T00:00:00Z'

const tx = (id: string, categoryId: string): LocalTransaction => ({
  id,
  type: 'spend',
  amount: 2400,
  currency: 'SAR',
  categoryId,
  walletId: 'w1',
  goalId: null,
  merchantId: null,
  date: '2026-06-12',
  note: null,
  source: null,
  transferId: null,
  plannedId: null,
  createdAt: STAMP,
  updatedAt: STAMP,
  version: 'v1',
  dirty: 0,
  deleted: 0,
})

const budget = (id: string, categoryId: string): LocalBudget => ({
  id,
  scopeType: 'category',
  categoryId,
  walletId: null,
  period: 'monthly',
  customDays: null,
  limit: 100000,
  currency: 'SAR',
  createdAt: STAMP,
  updatedAt: STAMP,
  version: 'v1',
  dirty: 0,
  deleted: 0,
})

const server = (over: Partial<Category> & { id: string }): Category => ({
  parentId: null,
  slug: over.id,
  name: over.id,
  type: 'spend',
  color: '#1F9D6B',
  icon: null,
  spendClass: null,
  position: 0,
  createdAt: STAMP,
  updatedAt: STAMP,
  version: 'server-v2',
  ...over,
})

// Dining and its Cafés merge into a new Food root, whose new Coffee child takes Cafés.
const plan: CategoryPlan = {
  summary: '',
  notes: [],
  categories: [
    planItem('food', { name: 'Food' }),
    planItem('coffee', { name: 'Coffee', parentKey: 'food', color: '' }),
    planItem('rent', { id: 'rent', name: 'Rent' }),
  ],
  mapping: [
    { categoryId: 'dining', version: 'v1', toKey: 'food', reason: '' },
    { categoryId: 'cafes', version: 'v1', toKey: 'coffee', reason: '' },
    { categoryId: 'rent', version: 'v1', toKey: 'rent', reason: '' },
  ],
}

beforeEach(async () => {
  for (const fn of [...Object.values(api), ...Object.values(sync)])
    fn.mockReset()
  watermarks.clearWatermark.mockReset()
  await Promise.all([
    db.categories.clear(),
    db.transactions.clear(),
    db.budgets.clear(),
    db.outbox.clear(),
  ])
  await db.categories.bulkPut([
    categoryRow({ id: 'dining', slug: 'dining' }),
    categoryRow({ id: 'cafes', slug: 'cafes', parentId: 'dining' }),
    categoryRow({ id: 'rent', slug: 'rent' }),
  ])
})

describe('applying a plan', () => {
  it('refiles this device’s rows, takes the server’s set and pulls again', async () => {
    await db.transactions.bulkPut([
      tx('t-dining', 'dining'),
      tx('t-cafes', 'cafes'),
      tx('t-rent', 'rent'),
    ])
    await db.budgets.put(budget('b-dining', 'dining'))
    api.apply.mockResolvedValue({
      categories: [
        server({ id: 'food-id', name: 'Food' }),
        server({ id: 'coffee-id', name: 'Coffee', parentId: 'food-id' }),
        server({ id: 'rent', name: 'Rent' }),
      ],
      ids: { food: 'food-id', coffee: 'coffee-id', rent: 'rent' },
    })

    await applyPlan(plan)

    const filed = async (id: string) =>
      (await db.transactions.get(id))?.categoryId
    expect(await filed('t-dining')).toBe('food-id')
    expect(await filed('t-cafes')).toBe('coffee-id')
    expect(await filed('t-rent')).toBe('rent')
    expect((await db.budgets.get('b-dining'))?.categoryId).toBe('food-id')
    expect((await db.categories.toArray()).map((c) => c.id).sort()).toEqual([
      'coffee-id',
      'food-id',
      'rent',
    ])
    expect(watermarks.clearWatermark).toHaveBeenCalledWith('transaction')
    expect(sync.pullAll).toHaveBeenCalled()
  })

  it('refuses while a category change is still queued', async () => {
    await db.outbox.add({
      op: 'update',
      entity: 'category',
      id: 'rent',
      payload: {},
      baseVersion: 'v1',
      createdAt: STAMP,
    })

    await expect(applyPlan(plan)).rejects.toMatchObject({
      code: 'category_plans.unsynced',
    })
    await expect(proposePlan('Simpler')).rejects.toMatchObject({
      code: 'category_plans.unsynced',
    })
    expect(api.apply).not.toHaveBeenCalled()
    expect(api.propose).not.toHaveBeenCalled()
  })

  it('sends the request trimmed, with the icons this app can draw', async () => {
    api.propose.mockResolvedValue(plan)

    await proposePlan('  Simpler please ')

    const [prompt, icons] = api.propose.mock.calls[0]
    expect(prompt).toBe('Simpler please')
    expect(icons).toContain('fork-knife')
  })
})
