import { useRef } from 'react'
import type { ComponentProps } from 'react'
import { Textarea } from '#/components/ui/textarea'
import { useAutoGrow } from '#/hooks/useAutoGrow'
import { cn } from '#/lib/utils'

/** Three lines to start, growing with the text up to a height past which it scrolls. */
export const AUTO_GROW =
  'field-sizing-fixed min-h-0 max-h-[220px] resize-none overflow-y-auto leading-[1.5]'

type Props = Omit<ComponentProps<'textarea'>, 'value'> & { value: string }

/** A multi-line field that grows with what is typed into it. */
export function AutoGrowTextarea({
  value,
  rows = 3,
  className,
  ...props
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useAutoGrow(ref, value)
  return (
    <Textarea
      {...props}
      ref={ref}
      rows={rows}
      value={value}
      className={cn(AUTO_GROW, className)}
    />
  )
}
