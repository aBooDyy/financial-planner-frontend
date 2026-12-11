import { useState } from 'react'
import { DialogActions } from '#/components/dialog/DialogActions'
import { ResponsiveDialog } from '#/components/ui/responsive-dialog'
import { usePlannedData } from '#/features/planned/hooks/usePlannedData'
import { InfoLine } from '#/features/planning/components/kit/InfoLine'
import type { OwnerKind } from '#/features/planning/data/funding'
import { useMoneyFigures } from '#/features/planning/hooks/useMoneyFigures'
import { usePlanning } from '#/features/planning/hooks/usePlanning'
import { useShortfall } from '#/features/planning/hooks/useShortfall'
import { usePlanningUi } from '#/features/planning/stores/planningUi'
import { shortfallSummary } from '#/features/planning/view/shortfall'
import type { ChangeTarget } from '#/features/planning/view/shortfall'
import { OverrunCard } from './OverrunCard'
import { ShortItemCard } from './ShortItemCard'
import type { OwnerLook } from './ShortItemCard'

/**
 * Why the plan is short: each bill or goal that won't be ready, when it bites, why, and what
 * the user can change. Every change opens over this sheet and comes back to it, so the user
 * sees the effect; nothing here changes the plan by itself.
 */
export function ShortfallSheet({ onClose }: { onClose: () => void }) {
  const view = useShortfall()
  const planning = usePlanning()
  const { inputs } = usePlannedData()
  const { figures } = useMoneyFigures()
  const openSheetFrom = usePlanningUi((s) => s.openSheetFrom)
  const [openKey, setOpenKey] = useState<string | null>(() => {
    const first = view.items.at(0)
    return first ? `${first.kind}:${first.ownerId}` : null
  })

  const base = inputs.base
  const ownerOf = (kind: OwnerKind, id: string): OwnerLook => {
    const o =
      kind === 'bill'
        ? inputs.bills.find((b) => b.id === id)
        : inputs.goals.find((g) => g.id === id)
    return {
      name: o?.name ?? (kind === 'bill' ? 'A bill' : 'A goal'),
      color: o?.color ?? 'var(--fp-text-3)',
      currency: o?.currency ?? base,
    }
  }
  const openOwner = (kind: OwnerKind, id: string) => openSheetFrom({ kind, id })
  const openIncome = () =>
    openSheetFrom({
      kind: 'income',
      id:
        planning.calendar.kind === 'paycheck'
          ? planning.calendar.stream.id
          : (inputs.income.at(0)?.id ?? null),
    })
  const change = (kind: OwnerKind, id: string) => (target: ChangeTarget) => {
    if (target === 'addMoney')
      openSheetFrom({ kind: 'addMoney', owner: { kind, id } })
    else if (target === 'income') openIncome()
    else openOwner(kind, id)
  }

  const fine = view.items.length === 0 && view.overrun === null
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={fine ? 'Your plan fits' : 'Why your plan is short'}
      description={shortfallSummary(
        view,
        (item) => ownerOf(item.kind, item.ownerId).name,
        planning.calendar,
        planning.today,
      )}
      contentClassName="sm:max-w-[560px]"
      footer={
        <DialogActions
          extra={
            fine ? null : (
              <button
                type="button"
                onClick={() => openSheetFrom({ kind: 'whatIf' })}
                className="rounded-[11px] px-3 py-2 text-[13px] font-bold text-fp-text-2 hover:bg-fp-surface-2"
              >
                Try changes in What if
              </button>
            )
          }
          submitLabel="Done"
          onSubmit={onClose}
        />
      }
    >
      {fine ? (
        <InfoLine>
          Every bill and goal is covered by its date. Nothing to change.
        </InfoLine>
      ) : null}

      {view.overrun ? (
        <OverrunCard
          overrun={view.overrun}
          calendar={planning.calendar}
          base={base}
          ownerOf={ownerOf}
          onOpenOwner={openOwner}
          onIncome={openIncome}
        />
      ) : null}

      {view.items.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {view.items.map((item) => {
            const key = `${item.kind}:${item.ownerId}`
            return (
              <ShortItemCard
                key={key}
                item={item}
                ownerOf={ownerOf}
                base={base}
                free={figures.header.free}
                today={planning.today}
                open={openKey === key}
                onToggle={() => setOpenKey(openKey === key ? null : key)}
                onOpenOwner={openOwner}
                onChange={change(item.kind, item.ownerId)}
              />
            )
          })}
        </ul>
      ) : null}
    </ResponsiveDialog>
  )
}
