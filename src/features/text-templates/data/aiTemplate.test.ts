import { describe, expect, it } from 'vitest'
import { ApiError } from '#/lib/apiError'
import { aiErrorText, aiScore, initialReadMode } from './aiTemplate'
import { extraDetails, extractionLine } from './readings'
import type { Extraction } from '#/features/text-templates/api/types'

const failure = (code: string, field?: string) =>
  new ApiError({
    status: 502,
    code,
    message: 'x',
    details: field ? [{ field, code }] : [],
  })

const extraction = (over: Partial<Extraction> = {}): Extraction => ({
  amount: 3850,
  currency: 'SAR',
  merchant: 'Jarir',
  complete: true,
  fields: {
    amount: { status: 'ok', raw: '38.50', line: 1 },
    currency: { status: 'ok', raw: 'SAR', line: 1 },
    merchant: { status: 'ok', raw: 'Jarir', line: 2 },
  },
  ...over,
})

describe('AI template helpers', () => {
  it('says why an AI request failed', () => {
    expect(aiErrorText(failure('ai.template_unverified'))).toMatch(
      /fewer examples/,
    )
    expect(aiErrorText(failure('ai.rate_limited'))).toMatch(/later/)
    expect(aiErrorText(failure('ai.unavailable'))).toMatch(/Tap the values/)
    expect(
      aiErrorText(failure('email_sync.rule.currency_invalid', 'currency.code')),
    ).toMatch(/currency/)
    expect(aiErrorText(new Error('boom'))).toMatch(/Try again/)
  })

  it('starts with the AI only when it can and nothing tapped is kept', () => {
    expect(initialReadMode(true, null)).toBe('ai')
    expect(initialReadMode(false, null)).toBe('tap')
    expect(
      initialReadMode(true, {
        kind: 'anchored_lines',
        amount: { label: null, numberIndex: null, decimal: 'auto' },
        currency: { mode: 'fixed', code: 'SAR' },
        merchant: null,
      }),
    ).toBe('tap')
  })

  it('scores how many examples the pattern read', () => {
    const learned = {
      template: null as never,
      readings: [extraction(), extraction({ complete: false, amount: null })],
      sent: [0],
      notes: null,
    }
    expect(aiScore(learned)).toEqual({ read: 1, total: 2 })
  })

  it('lists the date and card a reading found', () => {
    const full = extraction({
      occurredOn: '2026-12-04',
      cardLastDigits: '4471',
    })
    expect(extraDetails(full).map((d) => d.key)).toEqual(['date', 'card'])
    expect(extractionLine(full)).toContain('Card ••4471')
    expect(extractionLine(full)).toContain('2026')
    expect(extraDetails(extraction())).toEqual([])
  })

  it('lists the other party and their bank after the card', () => {
    const named = extraction({
      cardLastDigits: '4471',
      counterparty: 'AHMED ALI',
      counterpartyBank: 'Al Rajhi Bank',
    })
    expect(extraDetails(named)).toEqual([
      { key: 'card', label: 'Card', text: '••4471' },
      { key: 'counterparty', label: 'From / to', text: 'AHMED ALI' },
      { key: 'counterpartyBank', label: 'Their bank', text: 'Al Rajhi Bank' },
    ])
    expect(extractionLine(named)).toContain('AHMED ALI · Al Rajhi Bank')
  })
})
