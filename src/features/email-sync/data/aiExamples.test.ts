import { describe, expect, it } from 'vitest'
import type { EmailSample, InboxMessage } from '#/features/email-sync/api/types'
import { CURRENT_LAYOUT, aiLayouts, aiSamplesOf } from './aiExamples'
import { groupMessages } from './samples'

const message = (
  id: string,
  groupId: string,
  sender = 'alerts@bank.com',
): InboxMessage => ({
  id,
  groupId,
  senderEmail: sender,
  senderName: null,
  subject: `Subject ${groupId}`,
  date: null,
  bodyLines: [`body ${id}`],
  preview: '',
  likely: true,
})

const sampleOf = (m: InboxMessage): EmailSample => ({
  id: m.id,
  senderEmail: m.senderEmail,
  senderName: m.senderName,
  subject: m.subject,
  bodyLines: m.bodyLines,
})

describe('the emails the AI may read', () => {
  const messages = [
    message('a1', 'A'),
    message('a2', 'A'),
    message('b1', 'B'),
    message('b2', 'B'),
    message('c1', 'C', 'news@shop.com'),
  ]
  const groups = groupMessages(messages)
  const sample = sampleOf(messages[0])
  const similar = [sampleOf(messages[1])]

  it('lists the sample’s layout first, then the senders’ other layouts only', () => {
    const layouts = aiLayouts(sample, similar, groups, ['Alerts@Bank.com'])
    expect(layouts.map((l) => l.id)).toEqual([CURRENT_LAYOUT, 'B'])
    expect(layouts[0].samples.map((s) => s.id)).toEqual(['a1', 'a2'])
  })

  it('sends the ticked layouts’ emails once each, capped', () => {
    const layouts = aiLayouts(sample, similar, groups, ['alerts@bank.com'])
    const all = new Set([CURRENT_LAYOUT, 'B'])
    expect(aiSamplesOf(layouts, all, 20).map((s) => s.id)).toEqual([
      'a1',
      'a2',
      'b1',
      'b2',
    ])
    expect(aiSamplesOf(layouts, all, 3)).toHaveLength(3)
    expect(aiSamplesOf(layouts, new Set(['B']), 20).map((s) => s.id)).toEqual([
      'b1',
      'b2',
    ])
    expect(aiSamplesOf(layouts, new Set(), 20)).toEqual([])
  })
})
