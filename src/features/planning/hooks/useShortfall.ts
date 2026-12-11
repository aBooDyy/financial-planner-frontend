import { useMemo } from 'react'
import { usePlannedData } from '#/features/planned/hooks/usePlannedData'
import { eachPaycheck } from '#/features/planning/data/paycheck'
import { explainShortfall } from '#/features/planning/data/shortfall'
import type { ShortfallView } from '#/features/planning/data/shortfall'

/** What falls short in the plan and why, from the planner's one shared read. */
export function useShortfall(): ShortfallView {
  const { inputs, state } = usePlannedData()
  return useMemo(
    () => explainShortfall(inputs, state, eachPaycheck(inputs, state)),
    [inputs, state],
  )
}
