import { describe, expect, it } from 'vitest'
import { noteOneLine } from './note'

describe('noteOneLine', () => {
  it('joins lines with a dot, dropping blank ones', () => {
    expect(noteOneLine('Rent\nFrom: AHMED ALI\n\n  Bank: Al Rajhi  ')).toBe(
      'Rent · From: AHMED ALI · Bank: Al Rajhi',
    )
  })

  it('leaves a one-line note as it is', () => {
    expect(noteOneLine('Coffee')).toBe('Coffee')
  })
})
