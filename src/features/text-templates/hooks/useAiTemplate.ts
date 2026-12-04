import { useCallback, useRef, useState } from 'react'
import type { AiCurrency, AiLearned } from '#/features/text-templates/api/types'
import { aiErrorText } from '#/features/text-templates/data/aiTemplate'

export type AiTemplateCall<TSample, TResult extends AiLearned> = (
  samples: TSample[],
  currency: AiCurrency,
) => Promise<TResult>

export type AiTemplate<TSample, TResult extends AiLearned> = {
  pending: boolean
  error: string | null
  /** The last answer, with the examples it was asked about (in the same order). */
  answer: { samples: TSample[]; result: TResult } | null
  run: (samples: TSample[], currency: AiCurrency) => Promise<void>
  reset: () => void
}

/**
 * One explicit "write the pattern" request at a time. A newer request (or a reset) makes an
 * older answer stale, so it is dropped instead of overwriting what is on screen.
 */
export function useAiTemplate<TSample, TResult extends AiLearned>(
  call: AiTemplateCall<TSample, TResult>,
  onLearned: (result: TResult) => void,
): AiTemplate<TSample, TResult> {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [answer, setAnswer] =
    useState<AiTemplate<TSample, TResult>['answer']>(null)
  const latest = useRef(0)

  const run = useCallback(
    async (samples: TSample[], currency: AiCurrency) => {
      const ticket = (latest.current += 1)
      setPending(true)
      setError(null)
      try {
        const result = await call(samples, currency)
        if (ticket !== latest.current) return
        setAnswer({ samples, result })
        onLearned(result)
      } catch (failure) {
        if (ticket !== latest.current) return
        setError(aiErrorText(failure))
      } finally {
        if (ticket === latest.current) setPending(false)
      }
    },
    [call, onLearned],
  )

  const reset = useCallback(() => {
    latest.current += 1
    setPending(false)
    setError(null)
    setAnswer(null)
  }, [])

  return { pending, error, answer, run, reset }
}
