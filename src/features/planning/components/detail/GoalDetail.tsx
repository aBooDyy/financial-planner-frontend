import { useMemo, useState } from 'react'
import { useCategoryCatalog } from '#/features/categories/hooks/useCategoryCatalog'
import { goalOwner } from '#/features/planned/data/owners'
import { useGoalPlan } from '#/features/planned/hooks/useGoalPlan'
import { usePlannedData } from '#/features/planned/hooks/usePlannedData'
import { roundedSchedule, tracksOf } from '#/features/planning/data/funding'
import type { GoalStatus } from '#/features/planning/data/status'
import { useComingSetAsides } from '#/features/planning/hooks/useComingSetAsides'
import { useItemActions } from '#/features/planning/hooks/useItemActions'
import { usePlanning } from '#/features/planning/hooks/usePlanning'
import { usePlanningWallets } from '#/features/planning/hooks/usePlanningWallets'
import { usePlanningUi } from '#/features/planning/stores/planningUi'
import { money, monthYear, perPeriod } from '#/features/planning/view/format'
import { historyOf } from '#/features/planning/view/history'
import { goalChip } from '#/features/planning/view/itemCopy'
import { goalPlanText } from '#/features/planning/view/planText'
import { goalSavingView } from '#/features/planning/view/savingView'
import { DetailFrame } from './DetailFrame'
import {
  ComingSetAsides,
  DetailActions,
  DetailHero,
  DetailTabs,
  HeldIn,
  HistoryList,
} from './DetailParts'
import type { DetailAction } from './DetailParts'
import { PlanBox } from './PlanBox'
import { SavingHero } from './SavingHero'

type Tab = 'history' | 'plan'

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: 'history', label: 'History' },
  { value: 'plan', label: 'Plan' },
]

/** A goal's detail (04 §6): progress, then its history or its plan and what is coming. */
export function GoalDetail({
  goalId,
  onClose,
}: {
  goalId: string
  onClose: () => void
}) {
  const { inputs, state } = usePlannedData()
  const planning = usePlanning()
  const wallets = usePlanningWallets()
  const catalog = useCategoryCatalog()
  const actions = useItemActions()
  const openSheet = usePlanningUi((s) => s.openSheet)
  const plan = useGoalPlan(goalId)
  const [tab, setTab] = useState<Tab>('history')
  const owner = useMemo(() => goalOwner(goalId), [goalId])
  const coming = useComingSetAsides(owner)
  const goal = inputs.goals.find((g) => g.id === goalId)
  const status = planning.goals[goalId] as GoalStatus | undefined
  const history = useMemo(
    () =>
      goal
        ? historyOf({
            kind: 'goal',
            id: goal.id,
            currency: goal.currency,
            txns: inputs.txns,
            setAsides: inputs.setAsides,
            planned: inputs.planned,
            walletName: (id) =>
              id
                ? (wallets.byId.get(id)?.name ?? 'A deleted wallet')
                : 'No wallet',
            categoryName: (id) =>
              id && catalog.has(id)
                ? (catalog.pathOf(id).at(-1) ?? null)
                : null,
            rates: inputs.rates,
          })
        : [],
    [goal, inputs, wallets, catalog],
  )

  const plannedAhead = useMemo(() => {
    const track = tracksOf(state.funding, 'goal', goalId).at(0)
    if (!track || !goal) return 0
    return roundedSchedule(track.funded).reduce(
      (sum, amount, k) =>
        !goal.dueDate || state.funding.slots[k].date <= goal.dueDate
          ? sum + amount
          : sum,
      0,
    )
  }, [state.funding, goalId, goal])

  if (!goal || !status) return null
  const c = goal.currency
  const closed = goal.closedAt !== null
  const paused = goal.pausedAt !== null

  const paceNote = paused
    ? 'Paused'
    : closed
      ? 'Done'
      : status.perPaycheck > 0
        ? `Setting aside ${money(status.perPaycheck, c)} ${perPeriod(planning.calendar)}.`
        : null
  const saving =
    status.target > 0 && !closed
      ? goalSavingView(
          status,
          plannedAhead,
          paused ? null : (plan.view?.behind.behind ?? null),
          goal.dueDate,
          c,
        )
      : null

  const buttons: DetailAction[] = closed
    ? [
        {
          label: 'Reopen',
          primary: true,
          onClick: () => void actions.reopen(goal, 'goal'),
        },
        {
          label: 'Edit',
          onClick: () => openSheet({ kind: 'goal', id: goal.id }),
        },
      ]
    : [
        {
          label: 'Add money',
          primary: true,
          onClick: () =>
            openSheet({ kind: 'addMoney', owner: goalOwner(goal.id) }),
        },
        {
          label: 'Use it',
          onClick: () => openSheet({ kind: 'useIt', goalId: goal.id }),
        },
        {
          label: 'Edit',
          onClick: () => openSheet({ kind: 'goal', id: goal.id }),
        },
      ]

  return (
    <DetailFrame
      color={goal.color}
      title={goal.name}
      sub={[
        goal.mustHave ? 'Must have goal' : 'Nice to have goal',
        goal.dueDate ? `by ${monthYear(goal.dueDate)}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      menu={actions.goalMenu(goal)}
      onClose={onClose}
    >
      {saving ? (
        <SavingHero
          title={saving.title}
          when={goal.dueDate ? `by ${monthYear(goal.dueDate)}` : null}
          figure={saving.figure}
          fill={saving.fill}
          color={goal.color}
          chips={[goalChip(status, c), ...(saving.pace ? [saving.pace] : [])]}
          lines={[...(paceNote ? [paceNote] : []), ...saving.lines]}
        />
      ) : (
        <DetailHero
          label="Saved so far"
          value={
            status.target > 0
              ? `${money(status.progress, c)} of ${money(status.target, c)}`
              : money(status.progress, c)
          }
          progress={
            status.target > 0
              ? {
                  value: status.progress,
                  max: status.target,
                  color: goal.color,
                }
              : undefined
          }
          note={
            paused
              ? 'Paused'
              : closed
                ? 'Done'
                : status.perPaycheck > 0
                  ? `${money(status.perPaycheck, c)} ${perPeriod(planning.calendar)}`
                  : status.used > 0
                    ? `${money(status.used, c)} used so far`
                    : 'Nothing planned this paycheck'
          }
          chip={goalChip(status, c)}
        />
      )}
      <DetailActions actions={buttons} />
      <DetailTabs options={TABS} value={tab} onChange={setTab} />
      {tab === 'history' ? (
        <HistoryList lines={history} today={planning.today} />
      ) : (
        <>
          <HeldIn
            lines={status.heldIn}
            currency={c}
            wallets={wallets}
            owner={{ kind: 'goal', id: goal.id }}
            closed={closed}
          />
          <PlanBox
            text={goalPlanText(goal, status, planning.calendar)}
            plan={closed || paused ? null : plan.view}
            currency={c}
            calendar={planning.calendar}
            today={planning.today}
            lastRecalc={plan.lastRecalc}
            onRecalc={plan.recalc}
            onDismiss={plan.dismissRecalc}
          />
          <ComingSetAsides rows={coming} currency={c} today={planning.today} />
        </>
      )}
    </DetailFrame>
  )
}
