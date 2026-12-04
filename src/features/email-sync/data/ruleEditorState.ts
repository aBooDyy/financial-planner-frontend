import type {
  AiLearnResult,
  EmailRuleDraft,
  EmailRuleSet,
  EmailSample,
  LearnResult,
  RuleFilter,
} from '#/features/email-sync/api/types'
import {
  NO_PICKS,
  learnRequestOf,
  signatureOf,
} from '#/features/text-templates/data/mapping'
import {
  isTappingAction,
  tappingFor,
  tappingReducer,
  withSample,
} from '#/features/text-templates/data/tapping'
import type {
  Tapping,
  TappingAction,
} from '#/features/text-templates/data/tapping'
import { cleanTerms, newRule, sameRules, sendable, toDraft } from './ruleDraft'
import type { RuleDraft } from './ruleDraft'

export type OpenRule = Tapping<EmailSample> & {
  /** Where the rule sits (or will sit, for a new one) in the set. */
  index: number
  draft: RuleDraft
  isNew: boolean
  /** The learn request the draft's template answers; null when it came with the rule. */
  learnedFor: string | null
  /** The draft's template was written by the AI; taps learned after it replace it. */
  aiLearned: boolean
  /**
   * The filter still says only what the sample suggested, so a learned suggestion may refine
   * it. The first edit by hand makes it the user's.
   */
  autoFilter: boolean
}

export type RuleEditorState = {
  status: 'loading' | 'ready' | 'failed'
  /** The saved set's version — what the next save must send back. */
  version: string | null
  saved: RuleDraft[]
  rules: RuleDraft[]
  open: OpenRule | null
}

/** The fields of a rule a form edits directly; the filter and template have their own paths. */
export type RuleSettingsPatch = Partial<
  Pick<
    RuleDraft,
    | 'name'
    | 'enabled'
    | 'walletId'
    | 'type'
    | 'categoryId'
    | 'defaultMerchant'
    | 'autoConfirm'
  >
>

export type RuleEditorAction =
  | { type: 'loaded'; set: EmailRuleSet }
  | { type: 'failed' }
  | { type: 'add' }
  | { type: 'open'; index: number }
  | { type: 'close'; commit: boolean }
  | { type: 'remove'; index: number }
  | { type: 'move'; from: number; to: number }
  | { type: 'toggleEnabled'; index: number }
  | { type: 'edit'; patch: RuleSettingsPatch }
  | { type: 'editFilter'; patch: Partial<RuleFilter> }
  | { type: 'useSample'; sample: EmailSample; similar: EmailSample[] }
  | TappingAction
  | { type: 'learned'; signature: string; result: LearnResult }
  | { type: 'aiLearned'; result: AiLearnResult }
  | { type: 'startFrom'; ruleId: string | null; rulesMax: number }

export const initialRuleEditorState = (): RuleEditorState => ({
  status: 'loading',
  version: null,
  saved: [],
  rules: [],
  open: null,
})

const opened = (index: number, draft: RuleDraft, isNew: boolean): OpenRule => ({
  ...tappingFor<EmailSample>(draft.template),
  index,
  draft,
  isNew,
  learnedFor: null,
  aiLearned: false,
  autoFilter: isNew,
})

const withOpen = (
  state: RuleEditorState,
  change: (open: OpenRule) => OpenRule,
): RuleEditorState =>
  state.open ? { ...state, open: change(state.open) } : state

/** Filter terms as the user left them: trimmed, deduped, senders lower-cased. */
const mergeFilter = (
  filter: RuleFilter,
  patch: Partial<RuleFilter>,
): RuleFilter => {
  const next = { ...filter, ...patch }
  return {
    senders: cleanTerms(next.senders.map((s) => s.toLowerCase())),
    subjectAny: cleanTerms(next.subjectAny),
    bodyAny: cleanTerms(next.bodyAny),
    excludeAny: cleanTerms(next.excludeAny),
  }
}

export function ruleEditorReducer(
  state: RuleEditorState,
  action: RuleEditorAction,
): RuleEditorState {
  if (isTappingAction(action))
    return withOpen(state, (open) => tappingReducer(open, action))
  switch (action.type) {
    case 'loaded': {
      const rules = action.set.rules.map(toDraft)
      return {
        ...state,
        status: 'ready',
        version: action.set.version,
        saved: rules,
        rules,
      }
    }
    case 'failed':
      return { ...state, status: 'failed' }
    case 'add':
      return {
        ...state,
        open: opened(state.rules.length, newRule(), true),
      }
    case 'open': {
      if (action.index < 0 || action.index >= state.rules.length) return state
      return {
        ...state,
        open: opened(action.index, state.rules[action.index], false),
      }
    }
    case 'close': {
      const { open } = state
      if (!open) return state
      const rules = !action.commit
        ? state.rules
        : open.isNew
          ? [...state.rules, open.draft]
          : state.rules.map((r, i) => (i === open.index ? open.draft : r))
      return { ...state, rules, open: null }
    }
    case 'remove':
      return {
        ...state,
        rules: state.rules.filter((_, i) => i !== action.index),
      }
    case 'move': {
      const { from, to } = action
      if (from === to || to < 0 || to >= state.rules.length) return state
      const rules = [...state.rules]
      const [moved] = rules.splice(from, 1)
      rules.splice(to, 0, moved)
      return { ...state, rules }
    }
    case 'toggleEnabled':
      return {
        ...state,
        rules: state.rules.map((r, i) =>
          i === action.index ? { ...r, enabled: !r.enabled } : r,
        ),
      }
    case 'edit':
      return withOpen(state, (open) => {
        const draft = { ...open.draft, ...action.patch }
        if (action.patch.type && action.patch.type !== open.draft.type)
          draft.categoryId = null
        if (draft.walletId === null) draft.autoConfirm = false
        return { ...open, draft }
      })
    case 'editFilter':
      return withOpen(state, (open) => ({
        ...open,
        autoFilter: false,
        draft: {
          ...open.draft,
          filter: mergeFilter(open.draft.filter, action.patch),
        },
      }))
    case 'useSample':
      return withOpen(state, (open) => {
        const sender = action.sample.senderEmail.toLowerCase()
        const draft = open.autoFilter
          ? {
              ...open.draft,
              filter: { ...open.draft.filter, senders: [sender] },
              name:
                open.draft.name ||
                action.sample.senderName ||
                action.sample.senderEmail,
            }
          : open.draft
        return withSample({ ...open, draft }, action.sample, action.similar)
      })
    case 'learned':
      return withOpen(state, (open) => {
        if (signatureOf(learnRequestOf(open.mapping)) !== action.signature)
          return open
        const suggested = action.result.suggestedFilter
        const filter =
          open.autoFilter && suggested.senders.length > 0
            ? mergeFilter(open.draft.filter, suggested)
            : open.draft.filter
        return {
          ...open,
          learnedFor: action.signature,
          aiLearned: false,
          draft: { ...open.draft, template: action.result.template, filter },
        }
      })
    case 'aiLearned':
      return withOpen(state, (open) => {
        const suggested = action.result.suggestedFilter
        const filter =
          open.autoFilter && suggested.senders.length > 0
            ? mergeFilter(open.draft.filter, suggested)
            : open.draft.filter
        return {
          ...open,
          // The AI's template answers no taps, so none are left to contradict it.
          mapping: { ...open.mapping, picks: NO_PICKS },
          target: null,
          labelFor: null,
          learnedFor: null,
          aiLearned: true,
          draft: { ...open.draft, template: action.result.template, filter },
        }
      })
    case 'startFrom': {
      const handled = action.ruleId
        ? state.rules.findIndex((rule) => rule.id === action.ruleId)
        : -1
      if (handled >= 0)
        return ruleEditorReducer(state, { type: 'open', index: handled })
      if (state.rules.length < action.rulesMax)
        return ruleEditorReducer(state, { type: 'add' })
      return ruleEditorReducer(state, { type: 'open', index: 0 })
    }
  }
}

// --- Derived ------------------------------------------------------------------------------

/**
 * Whether the open rule's template answers the picks on screen. A rule opened without a
 * sample keeps the template it came with, as does one the AI wrote until something is
 * tapped; otherwise only a template learned from exactly those picks will do.
 */
export function templateCurrent(open: OpenRule): boolean {
  if (!open.mapping.sample) return open.draft.template !== null
  const tapped = Object.values(open.mapping.picks).some(Boolean)
  if (open.aiLearned && !tapped) return open.draft.template !== null
  const signature = signatureOf(learnRequestOf(open.mapping))
  return signature !== null && signature === open.learnedFor
}

/** The set with the open rule's edits in place — what a test tries. Rules that cannot be sent
 *  yet (a new rule with nothing learned) leave the set, and the focus moves with them. */
export function workingSet(state: Pick<RuleEditorState, 'rules' | 'open'>): {
  rules: EmailRuleDraft[]
  focusIndex: number | null
} {
  const { open } = state
  const drafts = !open
    ? state.rules
    : open.isNew
      ? [...state.rules, open.draft]
      : state.rules.map((r, i) => (i === open.index ? open.draft : r))
  const rules: EmailRuleDraft[] = []
  let focusIndex: number | null = null
  drafts.forEach((draft, index) => {
    const wire = sendable(draft)
    if (!wire) return
    if (open && index === open.index) focusIndex = rules.length
    rules.push(wire)
  })
  return { rules, focusIndex }
}

/** Whether leaving the open rule without Done would lose something typed, picked or learned. */
export function openRuleEdited(
  state: Pick<RuleEditorState, 'rules' | 'open'>,
): boolean {
  const { open } = state
  if (!open) return false
  const before = open.isNew ? newRule() : state.rules[open.index]
  return !sameRules([open.draft], [before])
}
