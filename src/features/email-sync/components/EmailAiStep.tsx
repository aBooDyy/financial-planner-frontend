import { useMemo, useState } from 'react'
import type { EmailSample } from '#/features/email-sync/api/types'
import {
  CURRENT_LAYOUT,
  aiLayouts,
  aiSamplesOf,
} from '#/features/email-sync/data/aiExamples'
import type { SampleGroup } from '#/features/email-sync/data/samples'
import type { EmailRuleEditorModel } from '#/features/email-sync/hooks/useEmailRuleEditor'
import { AiReadingList } from '#/features/text-templates/components/AiReadingList'
import { AiTemplatePanel } from '#/features/text-templates/components/AiTemplatePanel'
import { useAiTemplate } from '#/features/text-templates/hooks/useAiTemplate'
import { useConfigLimits } from '#/lib/config/appConfig'
import { AiLayoutChecklist } from './AiLayoutChecklist'

type Props = {
  model: EmailRuleEditorModel
  sample: EmailSample
  similar: EmailSample[]
  groups: SampleGroup[]
  online: boolean
}

/** Step 2 the AI way: tick the layouts to learn from, and let the AI write the pattern. */
export function EmailAiStep({ model, sample, similar, groups, online }: Props) {
  const { aiTemplateSamplesMax } = useConfigLimits()
  const senders = model.open?.draft.filter.senders ?? []
  const layouts = useMemo(
    () => aiLayouts(sample, similar, groups, senders),
    [sample, similar, groups, senders],
  )
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set([CURRENT_LAYOUT]),
  )
  const samples = useMemo(
    () => aiSamplesOf(layouts, ticked, aiTemplateSamplesMax),
    [layouts, ticked, aiTemplateSamplesMax],
  )
  const ai = useAiTemplate(model.aiLearn, model.applyAi)
  const currency = model.open?.mapping.options.currency ?? {
    mode: 'from_email' as const,
    code: null,
  }

  const toggle = (id: string, on: boolean) =>
    setTicked((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <AiTemplatePanel
      noun="email"
      examples={
        <AiLayoutChecklist
          layouts={layouts}
          ticked={ticked}
          onToggle={toggle}
        />
      }
      count={samples.length}
      max={aiTemplateSamplesMax}
      online={online}
      pending={ai.pending}
      error={ai.error}
      onRun={() => void ai.run(samples, currency)}
      results={
        ai.answer ? (
          <AiReadingList
            noun="email"
            learned={ai.answer.result}
            titles={ai.answer.samples.map((s) => s.subject || '(no subject)')}
          />
        ) : null
      }
    />
  )
}
