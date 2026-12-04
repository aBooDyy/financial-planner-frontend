import { ShieldCheck } from 'lucide-react'
import { FieldLabel } from '#/components/FieldLabel'
import { FieldMessage } from '#/components/FormRow'
import { Textarea } from '#/components/ui/textarea'

const EXAMPLES = [
  'Make it simpler — fewer, broader categories',
  'Split food into groceries, eating out and coffee',
  'I just went freelance — set up my income for it',
  'We have a new baby on the way',
]

type Props = {
  prompt: string
  max: number
  error: string | null
  onChange: (prompt: string) => void
  onSubmit: () => void
}

/** What the user wants from their categories, in their own words. */
export function PlanRequest({ prompt, max, error, onChange, onSubmit }: Props) {
  const over = prompt.length > max
  return (
    <>
      <div>
        <FieldLabel htmlFor="plan-request">
          What would you like from your categories?
        </FieldLabel>
        <Textarea
          id="plan-request"
          autoFocus
          rows={4}
          value={prompt}
          aria-invalid={over || error !== null || undefined}
          placeholder="e.g. I want to see how much goes on the kids, and I never use half of these"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit()
          }}
          className="min-h-[104px] resize-none"
        />
        <div className="mt-1 flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <FieldMessage
              error={over ? `Keep it under ${max} characters.` : error}
            />
          </div>
          <span className="shrink-0 pt-[7px] text-[11.5px] text-fp-text-3 tabular-nums">
            {prompt.length}/{max}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-[6px]">
        {EXAMPLES.map((example) => (
          <button
            key={example}
            type="button"
            onClick={() => onChange(example)}
            className="rounded-full border border-fp-border bg-fp-surface-2 px-[11px] py-[6px] text-start text-[12.5px] font-semibold text-fp-text-2 transition hover:border-fp-border-strong hover:text-fp-text"
          >
            {example}
          </button>
        ))}
      </div>

      <p className="flex items-start gap-2 rounded-[12px] bg-fp-surface-2 px-3 py-[10px] text-[12.5px] leading-[1.5] text-fp-text-2">
        <ShieldCheck
          size={16}
          strokeWidth={2}
          className="mt-px shrink-0 text-fp-accent-ink"
        />
        Only your category names, icons and how they nest are shared with the AI
        — never your transactions, amounts or notes. Nothing changes until you
        apply it.
      </p>
    </>
  )
}
