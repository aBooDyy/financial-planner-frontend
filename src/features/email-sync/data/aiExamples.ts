import type { EmailSample } from '#/features/email-sync/api/types'
import { groupsForSenders, sampleOf } from './samples'
import type { SampleGroup } from './samples'

/** One layout of the rule's mail: emails that read the same apart from their values. */
export type AiLayout = {
  id: string
  title: string
  samples: EmailSample[]
}

export const CURRENT_LAYOUT = 'current'

/**
 * What the AI may read: the sample's own layout (the sample and the emails like it) first, then
 * every other layout the rule's senders send.
 */
export function aiLayouts(
  sample: EmailSample,
  similar: EmailSample[],
  groups: SampleGroup[],
  senders: string[],
): AiLayout[] {
  const wanted = new Set(senders.map((s) => s.toLowerCase()))
  const own: AiLayout = {
    id: CURRENT_LAYOUT,
    title: sample.subject || '(no subject)',
    samples: [sample, ...similar],
  }
  const others = groupsForSenders(groups, senders)
    .filter((g) => wanted.has(g.senderEmail.toLowerCase()))
    .filter((g) => !g.members.some((m) => m.id === sample.id))
    .map((g) => ({
      id: g.id,
      title: g.representative.subject || '(no subject)',
      samples: g.members.map(sampleOf),
    }))
  return [own, ...others]
}

/** The ticked layouts' emails in order, each once, at most `max` of them. */
export function aiSamplesOf(
  layouts: AiLayout[],
  ticked: ReadonlySet<string>,
  max: number,
): EmailSample[] {
  const seen = new Set<string>()
  const out: EmailSample[] = []
  for (const layout of layouts) {
    if (!ticked.has(layout.id)) continue
    for (const sample of layout.samples) {
      const key = sample.id ?? `${layout.id}:${out.length}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(sample)
    }
  }
  return out.slice(0, Math.max(max, 0))
}
