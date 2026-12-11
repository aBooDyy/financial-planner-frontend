import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip'
import type { LaneTip as Tip } from '#/features/planning/view/yearLanes'
import { cn } from '#/lib/utils'

type Props = {
  tip: Tip
  /** A mouse click; a touch only toggles the tip. */
  onActivate?: () => void
  className?: string
  style?: CSSProperties
  children: ReactNode
}

/**
 * A Year ahead cell that explains itself: the tip shows on hover or focus, and on a tap,
 * since touch has no hover. A press anywhere else closes a tapped tip.
 */
export function LaneTip({
  tip,
  onActivate,
  className,
  style,
  children,
}: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const touched = useRef(false)

  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  return (
    <Tooltip open={open}>
      <TooltipTrigger asChild>
        <button
          ref={ref}
          type="button"
          aria-label={[tip.title, ...tip.lines].join('. ')}
          className={cn('outline-none', className)}
          style={style}
          onPointerDown={(e) => {
            touched.current = e.pointerType !== 'mouse'
          }}
          onPointerEnter={(e) => {
            if (e.pointerType === 'mouse') setOpen(true)
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setOpen(false)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false)
          }}
          onClick={() => {
            if (touched.current || !onActivate) setOpen((o) => !o)
            else onActivate()
          }}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-[240px]">
        <p className="font-bold">{tip.title}</p>
        {tip.lines.map((l) => (
          <p key={l} className="fp-sensitive">
            {l}
          </p>
        ))}
      </TooltipContent>
    </Tooltip>
  )
}
