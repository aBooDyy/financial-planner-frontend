import { useMemo } from 'react'
import { isoOf } from '#/features/planned/data/dates'
import { usePlannedData } from '#/features/planned/hooks/usePlannedData'
import { usePlanningUi } from '#/features/planning/stores/planningUi'
import { emergencyFundPreset } from '#/features/planning/view/emergencyFund'
import { PlanChooser } from './chooser/PlanChooser'
import { BillEditor } from './editors/BillEditor'
import { EverydayEditor } from './editors/EverydayEditor'
import { GoalEditor } from './editors/GoalEditor'
import { IncomeEditor } from './editors/IncomeEditor'
import { ConfirmPlannedDialog } from '#/features/planned/components/ConfirmPlannedDialog'
import { PaydayReviewSheet } from './review/PaydayReviewSheet'
import { AddMoneySheet } from './sheets/AddMoneySheet'
import { CycleAmountSheet } from './sheets/CycleAmountSheet'
import { DeleteItemConfirm } from './sheets/DeleteItemConfirm'
import { LeftoverSheet } from './sheets/LeftoverSheet'
import { MarkDoneSheet } from './sheets/MarkDoneSheet'
import { MoveSetAsideSheet } from './sheets/MoveSetAsideSheet'
import { PaymentEditorSheet } from './sheets/PaymentEditorSheet'
import { PayNowSheet } from './sheets/PayNowSheet'
import { SetAsideSheet } from './sheets/SetAsideSheet'
import { UseItSheet } from './sheets/UseItSheet'
import { ShortfallSheet } from './shortfall/ShortfallSheet'
import { WhatIfSheet } from './whatIf/WhatIfSheet'

/** The one sheet the Planning page has open, by kind. */
export function PlanningSheets() {
  const sheet = usePlanningUi((s) => s.sheet)
  const detail = usePlanningUi((s) => s.detail)
  const openSheet = usePlanningUi((s) => s.openSheet)
  const closeSheet = usePlanningUi((s) => s.closeSheet)
  const closeDetail = usePlanningUi((s) => s.closeDetail)
  const { inputs } = usePlannedData()
  const suggestion = useMemo(
    () =>
      emergencyFundPreset(
        inputs.goals,
        inputs.bills,
        inputs.base,
        inputs.rates,
      ),
    [inputs.goals, inputs.bills, inputs.base, inputs.rates],
  )

  const backToWhatIf = () => openSheet({ kind: 'whatIf' })

  if (!sheet) return null
  switch (sheet.kind) {
    case 'chooser':
      return (
        <PlanChooser
          open
          onClose={closeSheet}
          onPick={(kind) => openSheet({ kind, id: null })}
          onTry={backToWhatIf}
          suggestion={suggestion}
          onSuggestion={(preset) =>
            openSheet({ kind: 'goal', id: null, preset })
          }
        />
      )
    case 'bill':
      return (
        <BillEditor
          key={sheet.trial?.itemId ?? sheet.id ?? 'new'}
          id={sheet.id}
          trial={sheet.trial}
          onClose={sheet.trial ? backToWhatIf : closeSheet}
          onDelete={(id) =>
            openSheet({ kind: 'delete', target: { kind: 'bill', id } })
          }
        />
      )
    case 'goal':
      return (
        <GoalEditor
          key={sheet.trial?.itemId ?? sheet.id ?? 'new'}
          id={sheet.id}
          preset={sheet.preset}
          trial={sheet.trial}
          onClose={sheet.trial ? backToWhatIf : closeSheet}
          onDelete={(id) =>
            openSheet({ kind: 'delete', target: { kind: 'goal', id } })
          }
        />
      )
    case 'everyday':
      return (
        <EverydayEditor
          key={sheet.trial?.itemId ?? sheet.id ?? 'new'}
          id={sheet.id}
          trial={sheet.trial}
          onClose={sheet.trial ? backToWhatIf : closeSheet}
        />
      )
    case 'whatIf':
      return <WhatIfSheet onClose={closeSheet} />
    case 'income':
      return (
        <IncomeEditor
          key={sheet.id ?? 'new'}
          id={sheet.id}
          onClose={closeSheet}
          onDelete={(id) =>
            openSheet({ kind: 'delete', target: { kind: 'income', id } })
          }
        />
      )
    case 'addMoney':
      return <AddMoneySheet owner={sheet.owner} onClose={closeSheet} />
    case 'payNow':
      return (
        <PayNowSheet
          billId={sheet.billId}
          occurrence={sheet.occurrence}
          onClose={closeSheet}
          onLeftover={(report, payingWalletId) =>
            openSheet({
              kind: 'leftover',
              report,
              payingWalletId,
              date: isoOf(new Date()),
            })
          }
        />
      )
    case 'cycleAmount':
      return (
        <CycleAmountSheet
          billId={sheet.billId}
          occurrence={sheet.occurrence}
          onClose={closeSheet}
        />
      )
    case 'setAside':
      return <SetAsideSheet id={sheet.id} onClose={closeSheet} />
    case 'move':
      return <MoveSetAsideSheet from={sheet.from} onClose={closeSheet} />
    case 'payment':
      return (
        <PaymentEditorSheet
          transactionId={sheet.transactionId}
          onClose={closeSheet}
        />
      )
    case 'leftover':
      return (
        <LeftoverSheet
          report={sheet.report}
          payingWalletId={sheet.payingWalletId}
          date={sheet.date}
          onClose={closeSheet}
        />
      )
    case 'markDone':
      return <MarkDoneSheet owner={sheet.owner} onClose={closeSheet} />
    case 'useIt':
      return <UseItSheet goalId={sheet.goalId} onClose={closeSheet} />
    case 'confirmPlanned':
      return (
        <ConfirmPlannedDialog
          plannedId={sheet.plannedId}
          onOpenChange={(open) => {
            if (!open) closeSheet()
          }}
        />
      )
    case 'shortfall':
      return <ShortfallSheet onClose={closeSheet} />
    case 'review':
      return <PaydayReviewSheet payday={sheet.payday} onClose={closeSheet} />
    case 'delete':
      return (
        <DeleteItemConfirm
          target={sheet.target}
          onClose={closeSheet}
          onDeleted={() => {
            if (detail?.id === sheet.target.id) closeDetail()
          }}
        />
      )
    default:
      return null
  }
}
