import { Plus, X } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Textarea } from '#/components/ui/textarea'
import { SMALL_BUTTON } from './buttonStyles'

type Props = {
  /** The sample message the rule is built on; always the first example. */
  sample: string
  extra: string[]
  max: number
  onChange: (extra: string[]) => void
}

/** The messages the AI learns from: the sample, and more the user pastes beside it. */
export function TextAiExamples({ sample, extra, max, onChange }: Props) {
  const canAdd = extra.length + 1 < max
  const set = (index: number, text: string) =>
    onChange(extra.map((e, i) => (i === index ? text : e)))

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-[12px] font-bold text-fp-text-2">
        Examples to learn from
      </legend>
      <pre
        dir="auto"
        className="max-h-[110px] overflow-auto rounded-[10px] bg-fp-surface-2 px-3 py-2 text-start font-mono text-[12px] whitespace-pre-wrap text-fp-text-2"
      >
        {sample}
      </pre>
      {extra.map((text, index) => (
        <div key={index} className="flex items-start gap-2">
          <label htmlFor={`ai-example-${index}`} className="sr-only">
            Another message from the same sender
          </label>
          <Textarea
            id={`ai-example-${index}`}
            dir="auto"
            rows={3}
            value={text}
            spellCheck={false}
            placeholder="Paste another message from the same sender"
            onChange={(e) => set(index, e.target.value)}
            className="min-h-[72px] flex-1 text-start font-mono text-[12px]"
          />
          <Button
            type="button"
            variant="quiet"
            aria-label="Remove this example"
            onClick={() => onChange(extra.filter((_, i) => i !== index))}
            className={SMALL_BUTTON}
          >
            <X size={14} aria-hidden />
          </Button>
        </div>
      ))}
      {canAdd ? (
        <Button
          type="button"
          variant="quiet"
          onClick={() => onChange([...extra, ''])}
          className={`${SMALL_BUTTON} gap-1.5 self-start`}
        >
          <Plus size={14} aria-hidden />
          Add another message
        </Button>
      ) : null}
    </fieldset>
  )
}
