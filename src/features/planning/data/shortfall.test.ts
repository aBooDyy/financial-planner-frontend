import { describe, expect, it } from 'vitest'
import { bill, goal, income, m } from '#/features/planned/testing/fixtures'
import { scenario } from '#/features/planning/testing/state'
import type { Scenario } from '#/features/planning/testing/state'
import { eachPaycheck } from './paycheck'
import { explainShortfall } from './shortfall'

const TODAY = '2026-10-02'
/** SR 12,000 on the 25th. */
const SALARY = income({ id: 'salary', amount: m(12000), day: 25 })

const explain = (s: Partial<Scenario>) => {
  const { inputs, state } = scenario({
    income: [SALARY],
    today: TODAY,
    ...s,
  })
  return explainShortfall(inputs, state, eachPaycheck(inputs, state))
}

describe('explainShortfall', () => {
  it('is empty when the plan fits', () => {
    expect(
      explain({ goals: [goal({ target: m(5000), dueDate: '2027-06-30' })] }),
    ).toEqual({ items: [], overrun: null })
  })

  it('says a goal is too soon when even all of its paydays fall short', () => {
    const view = explain({
      goals: [goal({ id: 'car', target: m(40000), dueDate: '2026-11-30' })],
    })
    expect(view.items).toEqual([
      expect.objectContaining({
        kind: 'goal',
        ownerId: 'car',
        deadline: '2026-11-30',
        total: m(40000),
        already: 0,
        coming: m(24000),
        shortBy: m(16000),
        paydays: 2,
        firstPayday: '2026-10-25',
        lastPayday: '2026-11-25',
        cause: { kind: 'too_soon', room: m(24000) },
      }),
    ])
  })

  it('names what is paid first when the pay was there but went elsewhere', () => {
    const view = explain({
      bills: [
        bill({
          id: 'deposit',
          amount: m(9000),
          frequency: null,
          nextDue: '2026-11-01',
        }),
      ],
      goals: [goal({ id: 'trip', target: m(5000), dueDate: '2026-11-20' })],
    })
    expect(view.items).toEqual([
      expect.objectContaining({
        ownerId: 'trip',
        coming: m(3000),
        shortBy: m(2000),
        paydays: 1,
        cause: {
          kind: 'crowded',
          paidFirst: [{ kind: 'bill', ownerId: 'deposit', amount: m(9000) }],
          everyday: 0,
        },
      }),
    ])
  })

  it('counts what is already set aside towards the total', () => {
    const view = explain({
      goals: [goal({ id: 'car', target: m(40000), dueDate: '2026-11-30' })],
    })
    const [item] = view.items
    expect(item.already + item.coming + item.shortBy).toBe(item.total)
  })

  it('lays out the paycheck when the plan asks more than it brings', () => {
    const view = explain({
      bills: [bill({ id: 'rent', amount: m(9000), nextDue: '2026-11-01' })],
      goals: [goal({ id: 'save', amount: m(5000), mustHave: true })],
    })
    expect(view.overrun).toEqual({
      income: m(12000),
      planned: m(14000),
      asks: [
        { kind: 'bill', ownerId: 'rent', amount: m(9000) },
        { kind: 'goal', ownerId: 'save', amount: m(5000) },
      ],
      everyday: 0,
    })
  })
})
