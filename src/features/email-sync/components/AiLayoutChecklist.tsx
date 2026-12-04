import { Checkbox } from '#/components/ui/checkbox'
import type { AiLayout } from '#/features/email-sync/data/aiExamples'

type Props = {
  layouts: AiLayout[]
  ticked: ReadonlySet<string>
  onToggle: (id: string, on: boolean) => void
}

/** The layouts of the rule's mail the AI may read, each ticked as a whole. */
export function AiLayoutChecklist({ layouts, ticked, onToggle }: Props) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-[12px] font-bold text-fp-text-2">
        Examples to learn from
      </legend>
      <ul className="max-h-[220px] overflow-auto rounded-[12px] border-[1.5px] border-fp-border">
        {layouts.map((layout) => {
          const id = `ai-layout-${layout.id}`
          const count = layout.samples.length
          return (
            <li
              key={layout.id}
              className="flex items-center gap-2.5 border-b border-fp-border px-3 py-2 last:border-b-0"
            >
              <Checkbox
                id={id}
                checked={ticked.has(layout.id)}
                onCheckedChange={(on) => onToggle(layout.id, on === true)}
              />
              <label
                htmlFor={id}
                className="min-w-0 flex-1 cursor-pointer truncate text-[12.5px] text-fp-text"
              >
                <bdi>{layout.title}</bdi>
              </label>
              <span className="shrink-0 text-[11.5px] text-fp-text-3 tabular-nums">
                {count} {count === 1 ? 'email' : 'emails'}
              </span>
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
