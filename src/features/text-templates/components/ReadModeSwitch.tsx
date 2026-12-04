import { Sparkles, Pointer } from 'lucide-react'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group'
import type { ReadMode } from '#/features/text-templates/data/aiTemplate'

type Props = {
  mode: ReadMode
  onMode: (mode: ReadMode) => void
}

const ITEM =
  'gap-1.5 rounded-lg text-[12.5px] data-[state=on]:bg-fp-accent-soft data-[state=on]:text-fp-accent-ink'

/** Whether the rule learns from taps on the sample, or from the AI reading examples. */
export function ReadModeSwitch({ mode, onMode }: Props) {
  return (
    <ToggleGroup
      type="single"
      value={mode}
      spacing={1}
      variant="outline"
      aria-label="How to teach this rule"
      className="flex-wrap justify-start"
      onValueChange={(value) => {
        if (value === 'ai' || value === 'tap') onMode(value)
      }}
    >
      <ToggleGroupItem value="ai" className={ITEM}>
        <Sparkles size={14} strokeWidth={2} aria-hidden />
        Let AI read it
      </ToggleGroupItem>
      <ToggleGroupItem value="tap" className={ITEM}>
        <Pointer size={14} strokeWidth={2} aria-hidden />
        Tap the values
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
