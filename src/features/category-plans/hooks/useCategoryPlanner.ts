import { useRef, useState } from 'react'
import type { CategoryPlan } from '#/features/category-plans/api/types'
import {
  applyPlan,
  proposePlan,
} from '#/features/category-plans/data/applyPlan'
import { ApiError } from '#/lib/apiError'
import { messageForApiError } from '#/lib/errorMessages'

export type PlannerStep =
  | { step: 'ask' }
  | { step: 'thinking' }
  | { step: 'review'; proposed: CategoryPlan; plan: CategoryPlan }
  | { step: 'applying'; proposed: CategoryPlan; plan: CategoryPlan }
  | { step: 'done' }

export type CategoryPlanner = {
  open: boolean
  state: PlannerStep
  prompt: string
  error: string | null
  start: () => void
  close: () => void
  setPrompt: (prompt: string) => void
  ask: () => void
  /** Back to the request, keeping it, to ask for something else. */
  askAgain: () => void
  edit: (change: (plan: CategoryPlan) => CategoryPlan) => void
  /** Drop every edit and return to what the AI proposed. */
  undoEdits: () => void
  apply: () => void
}

const isStale = (e: unknown) =>
  e instanceof ApiError && e.code === 'settings.category.plan_stale'

/**
 * The planner dialog's state. A request in flight when the dialog closes or a new one starts
 * is ignored when it lands — each call carries the turn it was made in.
 */
export function useCategoryPlanner(): CategoryPlanner {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<PlannerStep>({ step: 'ask' })
  const [prompt, setPrompt] = useState('')
  const [error, setError] = useState<string | null>(null)
  const turn = useRef(0)

  const begin = (next: PlannerStep) => {
    turn.current += 1
    setError(null)
    setState(next)
    return turn.current
  }
  const current = (made: number) => made === turn.current

  const ask = () => {
    if (prompt.trim() === '') {
      setError(messageForApiError({ code: 'ai.prompt_required' }))
      return
    }
    const made = begin({ step: 'thinking' })
    proposePlan(prompt).then(
      (proposed) => {
        if (current(made))
          setState({ step: 'review', proposed, plan: proposed })
      },
      (e: unknown) => {
        if (!current(made)) return
        setState({ step: 'ask' })
        setError(messageForApiError(e))
      },
    )
  }

  const apply = () => {
    if (state.step !== 'review') return
    const { proposed, plan } = state
    const made = begin({ step: 'applying', proposed, plan })
    applyPlan(plan).then(
      () => {
        if (current(made)) setState({ step: 'done' })
      },
      (e: unknown) => {
        if (!current(made)) return
        // A stale plan can't be fixed by editing it; only a fresh proposal helps.
        setState(
          isStale(e) ? { step: 'ask' } : { step: 'review', proposed, plan },
        )
        setError(messageForApiError(e))
      },
    )
  }

  return {
    open,
    state,
    prompt,
    error,
    start: () => {
      begin({ step: 'ask' })
      setOpen(true)
    },
    close: () => {
      if (state.step === 'applying') return
      begin({ step: 'ask' })
      setOpen(false)
    },
    setPrompt: (next) => {
      setPrompt(next)
      setError(null)
    },
    ask,
    askAgain: () => begin({ step: 'ask' }),
    edit: (change) =>
      setState((s) =>
        s.step === 'review' ? { ...s, plan: change(s.plan) } : s,
      ),
    undoEdits: () =>
      setState((s) => (s.step === 'review' ? { ...s, plan: s.proposed } : s)),
    apply,
  }
}
