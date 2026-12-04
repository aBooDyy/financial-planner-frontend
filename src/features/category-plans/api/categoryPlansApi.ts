import { http } from '#/lib/http'
import type {
  AppliedPlan,
  AppliedPlanWire,
  CategoryPlan,
  CategoryPlanWire,
} from './types'
import { toAppliedPlan, toApplyPlanWire, toCategoryPlan } from './types'

/**
 * The AI category planner. Online only: a proposal changes nothing, and an apply rewrites the
 * whole set server-side in one step, so neither is ever queued in the outbox.
 */
export const categoryPlansApi = {
  /** `icons` is the pack this client can draw, so the model only picks from it. */
  propose: (
    prompt: string,
    icons: ReadonlyArray<string>,
  ): Promise<CategoryPlan> =>
    http
      .post<CategoryPlanWire>('/category-plans', { prompt, icons })
      .then(toCategoryPlan),

  apply: (plan: CategoryPlan): Promise<AppliedPlan> =>
    http
      .post<AppliedPlanWire>('/category-plans/apply', toApplyPlanWire(plan))
      .then(toAppliedPlan),
}
