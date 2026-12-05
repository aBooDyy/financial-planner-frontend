import { create } from 'zustand'
import type { PlanOwner } from '#/features/planned/data/owners'
import type { LeftoverReport } from '#/features/planning/data/leftover'

/** A goal the editor starts from (the Emergency fund suggestion). */
export type GoalPreset = {
  name: string
  target: number | null
  amount: number | null
  mustHave: boolean
}

/** What the Move sheet moves: one set-aside, or all an owner holds in one wallet. */
export type MoveFrom =
  | { kind: 'row'; id: string }
  | { kind: 'held'; owner: PlanOwner; walletId: string }

/** An editor trying something out: the item it edits in What if, or null for a new one. */
export type TrialTarget = { itemId: string | null }

/** The one modal the Planning page shows at a time. */
export type PlanningSheet =
  | { kind: 'chooser' }
  | { kind: 'bill'; id: string | null; trial?: TrialTarget }
  | { kind: 'goal'; id: string | null; preset?: GoalPreset; trial?: TrialTarget }
  | { kind: 'everyday'; id: string | null; trial?: TrialTarget }
  | { kind: 'whatIf' }
  | { kind: 'income'; id: string | null }
  | { kind: 'addMoney'; owner: PlanOwner }
  | { kind: 'payNow'; billId: string; occurrence?: string }
  | { kind: 'cycleAmount'; billId: string; occurrence: string }
  | { kind: 'setAside'; id: string }
  | { kind: 'move'; from: MoveFrom }
  | { kind: 'payment'; transactionId: string }
  | {
      kind: 'leftover'
      report: LeftoverReport
      /** Null when money held outside paid it all. */
      payingWalletId: string | null
      date: string
    }
  | { kind: 'markDone'; owner: PlanOwner }
  | { kind: 'useIt'; goalId: string }
  | { kind: 'delete'; target: { kind: 'bill' | 'goal' | 'income'; id: string } }
  | { kind: 'review'; payday: string | null }
  | { kind: 'confirmPlanned'; plannedId: string }

type PlanningUiState = {
  /** The bill or goal whose detail panel is open. */
  detail: PlanOwner | null
  sheet: PlanningSheet | null
  openDetail: (owner: PlanOwner) => void
  closeDetail: () => void
  openSheet: (sheet: PlanningSheet) => void
  closeSheet: () => void
}

/**
 * What the Planning page has open: the detail panel and the one sheet on top. Page-scoped UI
 * state in a store so a row deep in a section can open a sheet without threading callbacks.
 */
export const usePlanningUi = create<PlanningUiState>((set) => ({
  detail: null,
  sheet: null,
  openDetail: (detail) => set({ detail }),
  closeDetail: () => set({ detail: null }),
  openSheet: (sheet) => set({ sheet }),
  closeSheet: () => set({ sheet: null }),
}))
