import { useState } from 'react'
import type { ReactNode } from 'react'
import { Sparkles } from 'lucide-react'
import { ConfirmDialog } from '#/components/dialog/ConfirmDialog'
import { DialogActions } from '#/components/dialog/DialogActions'
import { DoneState } from '#/components/dialog/DoneState'
import { Button } from '#/components/ui/button'
import { ResponsiveDialog } from '#/components/ui/responsive-dialog'
import type { CategoryPlan } from '#/features/category-plans/api/types'
import { blankNames } from '#/features/category-plans/data/planEdits'
import type { PlanView } from '#/features/category-plans/data/planView'
import type { CategoryPlanner } from '#/features/category-plans/hooks/useCategoryPlanner'
import { usePlanView } from '#/features/category-plans/hooks/usePlanView'
import { useConfigLimits } from '#/lib/config/appConfig'
import { PlanRequest } from './PlanRequest'
import { PlanReview } from './PlanReview'
import { PlanThinking } from './PlanThinking'

type Props = { planner: CategoryPlanner }

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/**
 * Ask the AI for a new category set, review and edit it, then apply it. One dialog whose body
 * and footer follow the step, so moving between steps never closes and reopens it.
 */
export function CategoryPlannerDialog({ planner }: Props) {
  const { state } = planner
  const { aiPromptMax } = useConfigLimits()
  const [confirming, setConfirming] = useState(false)
  const reviewing = state.step === 'review' || state.step === 'applying'
  const done = state.step === 'done'

  return (
    <ResponsiveDialog
      open={planner.open}
      onOpenChange={(open) => {
        if (!open) planner.close()
      }}
      dismissible={state.step !== 'applying'}
      title={
        done ? (
          'Categories updated'
        ) : (
          <span className="inline-flex items-center gap-2">
            <Sparkles
              size={18}
              strokeWidth={2}
              className="text-fp-accent-ink"
            />
            Redesign with AI
          </span>
        )
      }
      description={
        reviewing
          ? `For: “${planner.prompt.trim()}”`
          : 'Describe what you want, and get a new set of categories to review before anything changes.'
      }
      hideHeader={done}
      contentClassName="sm:max-w-[640px]"
      sheetClassName={reviewing ? 'h-[92%]' : undefined}
      footer={
        done ? undefined : (
          <Footer
            planner={planner}
            ready={
              planner.prompt.trim() !== '' &&
              planner.prompt.length <= aiPromptMax
            }
            onApply={() => setConfirming(true)}
          />
        )
      }
    >
      {state.step === 'ask' ? (
        <PlanRequest
          prompt={planner.prompt}
          max={aiPromptMax}
          error={planner.error}
          onChange={planner.setPrompt}
          onSubmit={planner.ask}
        />
      ) : state.step === 'thinking' ? (
        <PlanThinking prompt={planner.prompt} />
      ) : reviewing ? (
        <ReviewBody
          planner={planner}
          proposed={state.proposed}
          plan={state.plan}
          confirming={confirming}
          setConfirming={setConfirming}
        />
      ) : (
        <DoneState
          title="Categories updated"
          sub="Everything filed under a merged category has moved with it."
          onDone={planner.close}
        />
      )}
    </ResponsiveDialog>
  )
}

function Footer({
  planner,
  ready,
  onApply,
}: {
  planner: CategoryPlanner
  ready: boolean
  onApply: () => void
}): ReactNode {
  const { state } = planner
  if (state.step === 'ask' || state.step === 'thinking') {
    const thinking = state.step === 'thinking'
    return (
      <DialogActions
        onCancel={planner.close}
        submitLabel={thinking ? 'Thinking…' : 'Suggest categories'}
        ready={ready}
        disabled={thinking}
        onSubmit={planner.ask}
      />
    )
  }
  if (state.step !== 'review' && state.step !== 'applying') return null
  const applying = state.step === 'applying'
  const unnamed = blankNames(state.plan).length > 0
  return (
    <DialogActions
      hint={planner.error ?? (unnamed ? 'Give every category a name.' : null)}
      extra={
        <Button
          type="button"
          variant="quiet"
          size="dialog"
          onClick={planner.askAgain}
          disabled={applying}
        >
          Ask again
        </Button>
      }
      onCancel={applying ? undefined : planner.close}
      cancelLabel="Discard"
      submitLabel={applying ? 'Applying…' : 'Apply'}
      ready={!unnamed}
      disabled={applying}
      onSubmit={() => {
        if (!unnamed) onApply()
      }}
    />
  )
}

function ReviewBody({
  planner,
  proposed,
  plan,
  confirming,
  setConfirming,
}: {
  planner: CategoryPlanner
  proposed: CategoryPlan
  plan: CategoryPlan
  confirming: boolean
  setConfirming: (open: boolean) => void
}) {
  const { view, catalog } = usePlanView(plan)
  return (
    <>
      <PlanReview
        plan={plan}
        view={view}
        catalog={catalog}
        onEdit={planner.edit}
        onUndoEdits={plan === proposed ? undefined : planner.undoEdits}
      />
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Apply the new categories?"
        tone="accent"
        icon={<Sparkles />}
        bullets={consequences(view)}
        confirmLabel="Apply"
        confirmVariant="default"
        onConfirm={() => {
          setConfirming(false)
          planner.apply()
        }}
      />
    </>
  )
}

function consequences(view: PlanView): string[] {
  const { added, merged, reshaped, moving } = view.stats
  const lines: string[] = []
  if (added > 0)
    lines.push(`${plural(added, 'new category', 'new categories')} added.`)
  if (reshaped > 0)
    lines.push(
      `${plural(reshaped, 'category', 'categories')} renamed or moved.`,
    )
  if (merged > 0)
    lines.push(
      `${plural(merged, 'category', 'categories')} merged away; ${plural(moving, 'entry moves', 'entries move')} with them, along with their bills, budgets and rules.`,
    )
  lines.push('This can’t be undone, but you can edit your categories any time.')
  return lines
}
