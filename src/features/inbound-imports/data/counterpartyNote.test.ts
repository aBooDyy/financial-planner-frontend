import { describe, expect, it } from 'vitest'
import { composeNote, counterpartyLines } from './counterpartyNote'

const READ = { counterparty: 'AHMED ALI', counterpartyBank: 'Al Rajhi Bank' }

describe('counterpartyLines', () => {
  it('names who sent money in, then their bank', () => {
    expect(counterpartyLines(READ, 'income')).toEqual([
      'From: AHMED ALI',
      'Bank: Al Rajhi Bank',
    ])
  })

  it('names who money went out to', () => {
    expect(counterpartyLines(READ, 'spend')).toEqual([
      'To: AHMED ALI',
      'Bank: Al Rajhi Bank',
    ])
  })

  it('keeps only what was read, trimmed', () => {
    expect(
      counterpartyLines(
        { counterparty: null, counterpartyBank: ' STC Pay ' },
        'spend',
      ),
    ).toEqual(['Bank: STC Pay'])
    expect(counterpartyLines({ counterparty: '  ' }, 'income')).toEqual([])
    expect(counterpartyLines({}, 'income')).toEqual([])
  })
})

describe('composeNote', () => {
  it('puts the lead first, then one line per detail', () => {
    expect(composeNote('Rent share', READ, 'income')).toBe(
      'Rent share\nFrom: AHMED ALI\nBank: Al Rajhi Bank',
    )
  })

  it('is just the counterparty without a lead, and empty with nothing read', () => {
    expect(composeNote(null, READ, 'spend')).toBe(
      'To: AHMED ALI\nBank: Al Rajhi Bank',
    )
    expect(composeNote('  ', {}, 'spend')).toBe('')
    expect(composeNote('Lunch', {}, 'spend')).toBe('Lunch')
  })

  it('never runs past what a note holds', () => {
    const note = composeNote('x'.repeat(190), READ, 'income')
    expect(note.length).toBeLessThanOrEqual(200)
    expect(note.startsWith('x'.repeat(190))).toBe(true)
  })
})
