import { useMemo, useState } from 'react'
import type { RuleEditorModel } from '#/features/integrations/hooks/useRuleEditor'
import { AiReadingList } from '#/features/text-templates/components/AiReadingList'
import { AiTemplatePanel } from '#/features/text-templates/components/AiTemplatePanel'
import type { Tapping } from '#/features/text-templates/data/tapping'
import { useAiTemplate } from '#/features/text-templates/hooks/useAiTemplate'
import { useConfigLimits } from '#/lib/config/appConfig'
import { TextAiExamples } from './TextAiExamples'

type Props = {
  model: RuleEditorModel
  tapping: Tapping
  online: boolean
}

/** A text rule's step 2 the AI way: the sample and a few more messages, read by the AI. */
export function TextAiStep({ model, tapping, online }: Props) {
  const { aiTemplateSamplesMax } = useConfigLimits()
  const [extra, setExtra] = useState<string[]>([])
  const ai = useAiTemplate(model.aiLearn, model.applyAi)
  const sample = tapping.mapping.sample?.bodyLines.join('\n') ?? ''
  const messages = useMemo(
    () => [sample, ...extra].filter((m) => m.trim() !== ''),
    [sample, extra],
  )

  return (
    <AiTemplatePanel
      noun="message"
      examples={
        <TextAiExamples
          sample={sample}
          extra={extra}
          max={aiTemplateSamplesMax}
          onChange={setExtra}
        />
      }
      count={messages.length}
      max={aiTemplateSamplesMax}
      online={online}
      pending={ai.pending}
      error={ai.error}
      onRun={() => void ai.run(messages, tapping.mapping.options.currency)}
      results={
        ai.answer ? (
          <AiReadingList
            noun="message"
            learned={ai.answer.result}
            titles={ai.answer.samples.map(
              (m) => m.split('\n').find((line) => line.trim()) ?? '',
            )}
          />
        ) : null
      }
    />
  )
}
