// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { YearMonth } from '#/features/planning/data/yearAhead'
import { goal, m } from '#/features/planned/testing/fixtures'
import { YearMonthCards } from './YearMonthCards'

afterEach(cleanup)

const car = goal({ id: 'car', name: 'Car' })

const month = (key: string, setAside: number): YearMonth => ({
  month: key,
  income: 0,
  monthlyBills: { total: 0, items: [] },
  bigBills: [],
  goalTargets: [],
  setAside: {
    total: setAside,
    byOwner: [
      { kind: 'goal', ownerId: 'car', color: car.color, amount: setAside },
    ],
  },
  fromPay: null,
})

describe('year month cards', () => {
  it("lists each month's breakdown with what is put aside for later", () => {
    render(
      <YearMonthCards
        ahead={{
          months: [month('2026-10', m(1000)), month('2026-11', m(250))],
          ramps: [],
          goals: [],
        }}
        bills={[]}
        goals={[car]}
        base="SAR"
        onOpen={vi.fn()}
      />,
    )
    const later = within(screen.getByRole('region', { name: 'Nov' })).getByRole(
      'region',
      { name: 'Put aside for later' },
    )
    expect(later.textContent).toContain('Car')
    expect(later.textContent).toContain('SR 250')
  })
})
