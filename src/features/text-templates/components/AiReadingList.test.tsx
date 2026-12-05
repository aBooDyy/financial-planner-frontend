// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Extraction } from '#/features/text-templates/api/types'
import { AiReadingList } from './AiReadingList'

const read = (over: Partial<Extraction> = {}): Extraction => ({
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

afterEach(cleanup)

describe('AiReadingList', () => {
  it('shows what each example read, which the AI saw, and its note', () => {
    render(
      <AiReadingList
        noun="email"
        titles={['Purchase', 'Refund']}
        learned={{
          template: null as never,
          readings: [
            read({ cardLastDigits: '4471', counterparty: 'AHMED ALI' }),
            read({
              complete: false,
              amount: null,
              fields: {
                amount: { status: 'anchor_not_found', raw: null, line: null },
                currency: { status: 'ok', raw: 'SAR', line: 1 },
                merchant: { status: 'not_set', raw: null, line: null },
              },
            }),
          ],
          sent: [0],
          notes: 'Refunds are written differently.',
        }}
      />,
    )
    expect(screen.getByText('Read 1 of 2 emails')).toBeTruthy()
    expect(screen.getByText(/Card ••4471 · AHMED ALI/)).toBeTruthy()
    expect(screen.getAllByText('shown to AI')).toHaveLength(1)
    expect(screen.getByText(/Couldn’t find the amount’s line/)).toBeTruthy()
    expect(screen.getByText('Refunds are written differently.')).toBeTruthy()
  })
})
