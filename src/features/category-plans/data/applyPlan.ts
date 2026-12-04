import { db } from '#/db/db'
import { flushOutbox, pullAll } from '#/db/sync'
import { clearWatermark } from '#/db/watermarks'
import { serverCategoryToLocal } from '#/features/categories/data/mappers'
import { refileLocally, refileTables } from '#/features/categories/data/refile'
import { categoryPlansApi } from '#/features/category-plans/api/categoryPlansApi'
import type {
  AppliedPlan,
  CategoryPlan,
} from '#/features/category-plans/api/types'
import { ICON_IDS } from '#/lib/icons/catalog.gen'
import { ApiError } from '#/lib/apiError'

const UNSYNCED = 'category_plans.unsynced'

/**
 * A plan is made against the server's categories and replaces them wholesale, so a category
 * edit still queued on this device would be lost or refused. Other queued rows are fine: the
 * refile below rewrites their payloads.
 */
async function requireCategoriesSynced(): Promise<void> {
  await flushOutbox()
  const pending = await db.outbox
    .filter((entry) => entry.entity === 'category')
    .count()
  if (pending > 0) {
    throw new ApiError({
      code: UNSYNCED,
      message: 'Category changes are still queued.',
      status: 0,
    })
  }
}

export async function proposePlan(prompt: string): Promise<CategoryPlan> {
  await requireCategoriesSynced()
  return categoryPlansApi.propose(prompt.trim(), ICON_IDS)
}

export async function applyPlan(plan: CategoryPlan): Promise<void> {
  await requireCategoriesSynced()
  const applied = await categoryPlansApi.apply(plan)
  await mirrorLocally(plan, applied)
  // The server rewrote every row it moved with a new version; start the deltas over so this
  // device holds those versions, not the refiled copies above.
  await clearWatermark('transaction')
  await clearWatermark('planned')
  await clearWatermark('merchant')
  await pullAll()
}

/**
 * Do on this device what the server just did, in one step: everything filed under a category
 * that went away moves to where the plan sent it, and the category set becomes the server's.
 */
async function mirrorLocally(
  plan: CategoryPlan,
  applied: AppliedPlan,
): Promise<void> {
  const rootOf = new Map(
    applied.categories.map((c) => [c.id, c.parentId ?? c.id]),
  )
  await db.transaction('rw', refileTables(), async () => {
    for (const move of plan.mapping) {
      const to = applied.ids[move.toKey]
      if (!to || to === move.categoryId) continue
      await refileLocally(new Set([move.categoryId]), to, rootOf.get(to) ?? to)
    }
    await db.categories.clear()
    await db.categories.bulkPut(applied.categories.map(serverCategoryToLocal))
  })
}
