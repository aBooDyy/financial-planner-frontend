import type { ReactNode } from 'react'
import { CloudOff, Loader2, Sparkles } from 'lucide-react'
import { NoteBox } from '#/components/dialog/NoteBox'
import { Button } from '#/components/ui/button'

type Props = {
  /** The examples the user chose from, however this source lists them. */
  examples: ReactNode
  /** How many examples are ticked, and the most one request takes. */
  count: number
  max: number
  /** An email, a message. */
  noun: string
  online: boolean
  pending: boolean
  error: string | null
  onRun: () => void
  /** What the last answer read, once there is one. */
  results: ReactNode
}

/**
 * The AI way to teach a rule: pick a few examples, and the AI writes the pattern that reads
 * them — checked on every one before it is kept.
 */
export function AiTemplatePanel({
  examples,
  count,
  max,
  noun,
  online,
  pending,
  error,
  onRun,
  results,
}: Props) {
  if (!online)
    return (
      <NoteBox tone="neutral" icon={<CloudOff />}>
        Letting AI read your {noun}s needs a connection.
      </NoteBox>
    )
  return (
    <div className="flex flex-col gap-3">
      {examples}
      <p className="text-[12px] leading-[1.5] text-fp-text-3">
        The ticked {noun}s are sent to the AI to write the pattern. Ones that
        look alike are sent once; the rest only check its work.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={onRun}
          disabled={pending || count === 0 || count > max}
          className="gap-1.5"
        >
          {pending ? (
            <Loader2 size={15} className="animate-spin" aria-hidden />
          ) : (
            <Sparkles size={15} strokeWidth={2} aria-hidden />
          )}
          {pending ? 'Writing the pattern…' : 'Write the pattern'}
        </Button>
        <span className="text-[12px] text-fp-text-3 tabular-nums">
          {count} of up to {max} ticked
        </span>
      </div>
      {error ? (
        <p role="alert" className="text-[12.5px] font-semibold text-fp-danger">
          {error}
        </p>
      ) : null}
      {results}
    </div>
  )
}
