import { describe, expect, it } from 'vitest'
import {
  toAiCurrencyWire,
  toAiLearned,
  toExtraction,
  toTemplate,
  toTemplateWire,
} from './types'
import type { ExtractionWire, PatternsTemplateWire } from './types'

const PATTERNS_WIRE: PatternsTemplateWire = {
  kind: 'patterns',
  amount: { pattern: 'Amount: ([\\d,.]+)', decimal: 'DOT' },
  currency: {
    mode: 'FROM_EMAIL',
    pattern: 'Amount: (SR|SAR)',
    aliases: { sr: 'SAR' },
    code: 'SAR',
  },
  merchant: { pattern: 'At: (.+)' },
  date: { pattern: 'On (\\S+)', order: 'DMY' },
  card: { pattern: 'card \\*+(\\d{4})' },
  counterparty: { pattern: 'From: (.+)' },
  counterparty_bank: { pattern: 'Bank: (.+)' },
}

const reading = (status: 'OK' | 'NOT_SET', raw: string | null = null) => ({
  status,
  raw,
  line: raw ? 1 : null,
})

const EXTRACTION_WIRE: ExtractionWire = {
  amount: 3850,
  currency: 'SAR',
  merchant: 'Jarir',
  occurred_on: '2026-12-04',
  card_last_digits: '4471',
  counterparty: 'AHMED ALI',
  counterparty_bank: 'Al Rajhi Bank',
  complete: true,
  fields: {
    amount: reading('OK', '38.50'),
    currency: reading('OK', 'SR'),
    merchant: reading('OK', 'Jarir'),
    date: reading('OK', '04/12/2026'),
    card: reading('OK', '4471'),
    counterparty: reading('OK', 'AHMED ALI'),
    counterparty_bank: reading('OK', 'Al Rajhi Bank'),
  },
}

describe('a patterns template on the wire', () => {
  it('maps every field and round-trips', () => {
    const template = toTemplate(PATTERNS_WIRE)
    expect(template).toEqual({
      kind: 'patterns',
      amount: { pattern: 'Amount: ([\\d,.]+)', decimal: 'dot' },
      currency: {
        mode: 'from_email',
        pattern: 'Amount: (SR|SAR)',
        aliases: { sr: 'SAR' },
        code: 'SAR',
      },
      merchant: { pattern: 'At: (.+)' },
      date: { pattern: 'On (\\S+)', order: 'dmy' },
      card: { pattern: 'card \\*+(\\d{4})' },
      counterparty: { pattern: 'From: (.+)' },
      counterpartyBank: { pattern: 'Bank: (.+)' },
    })
    expect(toTemplateWire(template)).toEqual(PATTERNS_WIRE)
  })

  it('reads a fixed currency, and no merchant, date or card', () => {
    const template = toTemplate({
      kind: 'patterns',
      amount: { pattern: '([\\d.]+)', decimal: 'AUTO' },
      currency: { mode: 'FIXED', code: 'KWD' },
      merchant: null,
      date: null,
    })
    expect(template).toMatchObject({
      currency: { mode: 'fixed', code: 'KWD' },
      merchant: null,
      date: null,
      card: null,
      counterparty: null,
      counterpartyBank: null,
    })
    expect(toTemplateWire(template)).toMatchObject({
      currency: { mode: 'FIXED', code: 'KWD' },
      card: null,
      counterparty: null,
      counterparty_bank: null,
    })
  })

  it('still maps an anchored template', () => {
    const wire = {
      kind: 'anchored_lines' as const,
      amount: { label: null, number_index: 2, decimal: 'COMMA' as const },
      currency: { mode: 'FIXED' as const, code: 'EUR' },
      merchant: null,
    }
    expect(toTemplateWire(toTemplate(wire))).toEqual(wire)
  })
})

describe('a reading on the wire', () => {
  it('carries the stated date and the card digits', () => {
    const extraction = toExtraction(EXTRACTION_WIRE)
    expect(extraction.occurredOn).toBe('2026-12-04')
    expect(extraction.cardLastDigits).toBe('4471')
    expect(extraction.dateReading).toEqual({
      status: 'ok',
      raw: '04/12/2026',
      line: 1,
    })
    expect(extraction.cardReading?.raw).toBe('4471')
  })

  it('carries the other party of a transfer and their bank', () => {
    const extraction = toExtraction(EXTRACTION_WIRE)
    expect(extraction.counterparty).toBe('AHMED ALI')
    expect(extraction.counterpartyBank).toBe('Al Rajhi Bank')
    expect(extraction.counterpartyReading?.raw).toBe('AHMED ALI')
    expect(extraction.counterpartyBankReading?.raw).toBe('Al Rajhi Bank')
  })

  it('leaves them empty for a server that does not send them', () => {
    const {
      occurred_on: _d,
      card_last_digits: _c,
      counterparty: _p,
      counterparty_bank: _b,
      ...rest
    } = EXTRACTION_WIRE
    const extraction = toExtraction({
      ...rest,
      fields: {
        amount: EXTRACTION_WIRE.fields.amount,
        currency: EXTRACTION_WIRE.fields.currency,
        merchant: EXTRACTION_WIRE.fields.merchant,
      },
    })
    expect(extraction.occurredOn).toBeNull()
    expect(extraction.cardLastDigits).toBeNull()
    expect(extraction.dateReading).toBeNull()
    expect(extraction.cardReading).toBeNull()
    expect(extraction.counterparty).toBeNull()
    expect(extraction.counterpartyBank).toBeNull()
    expect(extraction.counterpartyReading).toBeNull()
    expect(extraction.counterpartyBankReading).toBeNull()
  })
})

describe('an AI answer', () => {
  it('maps the template, the readings, what was sent and the note', () => {
    const learned = toAiLearned({
      template: PATTERNS_WIRE,
      readings: [EXTRACTION_WIRE],
      sent: [0],
      notes: '  The card is masked.  ',
    })
    expect(learned.template.kind).toBe('patterns')
    expect(learned.readings[0].amount).toBe(3850)
    expect(learned.sent).toEqual([0])
    expect(learned.notes).toBe('The card is masked.')
    expect(
      toAiLearned({
        ...learned,
        template: PATTERNS_WIRE,
        readings: [],
        notes: ' ',
      }).notes,
    ).toBeNull()
  })

  it('sends a fixed currency with its code, and a read one without', () => {
    expect(toAiCurrencyWire({ mode: 'fixed', code: 'SAR' })).toEqual({
      mode: 'FIXED',
      code: 'SAR',
    })
    expect(toAiCurrencyWire({ mode: 'from_email', code: 'SAR' })).toEqual({
      mode: 'FROM_EMAIL',
      code: null,
    })
  })
})
