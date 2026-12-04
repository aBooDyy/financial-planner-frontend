import type { ReactNode } from 'react'
import { cn } from '#/lib/utils'

type Tone = 'new' | 'merge' | 'change'

const TONE: Record<Tone, string> = {
  new: 'bg-fp-accent-soft text-fp-accent-ink',
  merge: 'bg-fp-warn-soft text-fp-warn',
  change: 'bg-fp-surface-2 text-fp-text-2 border border-fp-border',
}

/** A short status pill on a plan row: New, Merged, Renamed… */
export function PlanBadge({
  tone,
  children,
}: {
  tone: Tone
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-[2px] text-[11px] leading-[1.4] font-bold whitespace-nowrap',
        TONE[tone],
      )}
    >
      {children}
    </span>
  )
}
