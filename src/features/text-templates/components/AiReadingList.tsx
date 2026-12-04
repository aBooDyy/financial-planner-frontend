import { AlertTriangle, Check } from 'lucide-react'
import { NoteBox } from '#/components/dialog/NoteBox'
import type { AiLearned } from '#/features/text-templates/api/types'
import { aiScore } from '#/features/text-templates/data/aiTemplate'
import { extractionLine } from '#/features/text-templates/data/readings'
import { cn } from '#/lib/utils'

type Props = {
  learned: AiLearned
  /** What each example is called on screen, in the order they were sent. */
  titles: string[]
  /** An email, a message. */
  noun: string
}

/** The AI's pattern read back over every example: what it found, and which ones it saw. */
export function AiReadingList({ learned, titles, noun }: Props) {
  const { read, total } = aiScore(learned)
  const all = read === total
  const sent = new Set(learned.sent)
  const plural = total === 1 ? noun : `${noun}s`

  return (
    <div className="flex flex-col gap-2">
      <div role="status">
        <NoteBox
          tone={all ? 'accent' : 'warn'}
          icon={all ? <Check strokeWidth={2.4} /> : <AlertTriangle />}
        >
          Read {read} of {total} {plural}
        </NoteBox>
      </div>
      <ul className="max-h-[260px] overflow-auto rounded-[12px] border-[1.5px] border-fp-border">
        {learned.readings.map((reading, index) => (
          <li
            key={index}
            className="flex items-center gap-2.5 border-b border-fp-border px-3 py-2 last:border-b-0"
          >
            {reading.complete ? (
              <Check
                size={13}
                strokeWidth={2.4}
                className="shrink-0 text-fp-accent-ink"
                aria-label="Read"
              />
            ) : (
              <AlertTriangle
                size={13}
                strokeWidth={2}
                className="shrink-0 text-fp-warn"
                aria-label="Not read"
              />
            )}
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-fp-text-2">
              <bdi>{titles[index] ?? `${noun} ${index + 1}`}</bdi>
              {sent.has(index) ? (
                <span className="ms-1.5 rounded-full bg-fp-surface-2 px-1.5 py-px text-[10.5px] font-bold text-fp-text-3">
                  shown to AI
                </span>
              ) : null}
            </span>
            <span
              className={cn(
                'max-w-[60%] shrink-0 truncate text-[12.5px] font-semibold tabular-nums',
                reading.complete ? 'text-fp-text' : 'text-fp-warn',
              )}
            >
              <bdi>{extractionLine(reading)}</bdi>
            </span>
          </li>
        ))}
      </ul>
      {learned.notes ? (
        <p className="text-[12px] leading-[1.5] text-fp-text-3">
          <span className="font-semibold text-fp-text-2">AI note: </span>
          {learned.notes}
        </p>
      ) : null}
    </div>
  )
}
