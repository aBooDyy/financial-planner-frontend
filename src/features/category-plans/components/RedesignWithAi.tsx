import { Sparkles } from 'lucide-react'
import { ReasonTooltip } from '#/components/ReasonTooltip'
import { Button } from '#/components/ui/button'
import { useCategoryPlanner } from '#/features/category-plans/hooks/useCategoryPlanner'
import { useOnline } from '#/hooks/useOnline'
import { useAiConfig } from '#/lib/config/appConfig'
import { CategoryPlannerDialog } from './CategoryPlannerDialog'

/**
 * The planner's entry point and its dialog. Absent when this deployment has no AI; offline it
 * stays visible but explains itself, since the planner needs the server.
 */
export function RedesignWithAi() {
  const { categoryPlans } = useAiConfig()
  const online = useOnline()
  const planner = useCategoryPlanner()
  if (!categoryPlans) return null

  return (
    <>
      <ReasonTooltip
        reason={online ? null : 'Redesigning with AI needs a connection.'}
      >
        <Button
          type="button"
          variant="quiet"
          onClick={online ? planner.start : undefined}
          aria-disabled={!online || undefined}
          className="gap-1.5 rounded-[11px] px-[13px] py-[9px] text-[13px] font-bold aria-disabled:opacity-60"
        >
          <Sparkles
            size={15}
            strokeWidth={2.2}
            className="text-fp-accent-ink"
          />
          Redesign with AI
        </Button>
      </ReasonTooltip>
      <CategoryPlannerDialog planner={planner} />
    </>
  )
}
