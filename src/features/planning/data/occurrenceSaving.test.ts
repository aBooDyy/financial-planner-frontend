import { describe, expect, it } from 'vitest'
import {
  bill,
  income,
  m,
  planned,
  setAside,
} from '#/features/planned/testing/fixtures'
import { plannedScenario, scenario } from '#/features/planning/testing/state'
import { occurrenceForSetAside, occurrenceSavings } from './occurrenceSaving'
import { paymentRowsOf } from './occurrences'

/** SR 12,000 on the 25th; a SR 1,200 bill due every Mar 1. */
const SALARY = income({ id: 'salary', amount: m(12000), day: 25 })
const INSURANCE = bill({
  id: 'ins',
  name: 'Car insurance',
  amount: m(1200),
  frequency: 'annual',
  nextDue: '2027-03-01',
})

const held = (amount: number, occurrence = '2027-03-01') =>
  setAside({
    goalId: null,
    billId: 'ins',
    occurrence,
    walletId: 'main',
    amount: m(amount),
  })

const stored = (date: string, amount: number) =>
  planned({
    origin: 'bill',
    goalId: null,
    billId: 'ins',
    occurrence: date,
    date,
    amount: m(amount),
  })

describe('occurrence savings', () => {
  it('names the due date, what is set aside and what the plan still adds', () => {
    const w = plannedScenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(200)],
      today: '2026-12-02',
    })
    const [current, ...rest] = occurrenceSavings(
      INSURANCE,
      w.inputs,
      w.state,
      w.today,
    )
    expect(rest).toEqual([])
    expect(current).toMatchObject({
      occurrence: '2027-03-01',
      amount: m(1200),
      saved: m(200),
      planned: m(1000),
      short: 0,
      next: { date: '2026-12-25' },
      lastOn: '2027-02-25',
    })
  })

  it('compares with what the stored plan had set aside by today', () => {
    const w = scenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(200)],
      planned: [stored('2026-10-25', 240), stored('2026-11-25', 240)],
      today: '2026-12-02',
    })
    const [current] = occurrenceSavings(INSURANCE, w.inputs, w.state, w.today)
    expect(current.expected).toBe(m(480))
  })

  it('keeps money someone else covers out of what the plan expected of you', () => {
    const fromDad = setAside({
      goalId: null,
      billId: 'ins',
      occurrence: '2027-03-01',
      source: 'outside',
      walletId: null,
      externalLabel: 'Dad',
      amount: m(1000),
    })
    const w = scenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(100), fromDad],
      planned: [stored('2026-10-25', 240), stored('2026-11-25', 240)],
      today: '2026-12-02',
    })
    const [current] = occurrenceSavings(INSURANCE, w.inputs, w.state, w.today)
    expect(current).toMatchObject({
      saved: m(1100),
      fromOthers: m(1000),
      othersLabels: ['Dad'],
      planned: m(100),
      // Your part is 200, so the plan can't have expected more of you.
      expected: m(200),
    })
  })

  it('adds the next due date once money goes toward it', () => {
    const w = plannedScenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(1200), held(100, '2028-03-01')],
      today: '2027-02-27',
    })
    const savings = occurrenceSavings(INSURANCE, w.inputs, w.state, w.today)
    expect(savings.map((s) => [s.occurrence, s.saved, s.expected])).toEqual([
      ['2027-03-01', m(1200), 0],
      ['2028-03-01', m(100), null],
    ])
  })

  it('leaves the next due date out until money goes toward it', () => {
    const w = plannedScenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(1200)],
      today: '2027-02-27',
    })
    expect(
      occurrenceSavings(INSURANCE, w.inputs, w.state, w.today).map(
        (s) => s.occurrence,
      ),
    ).toEqual(['2027-03-01'])
  })

  it('says which due date a planned set-aside goes toward', () => {
    const w = plannedScenario({
      income: [SALARY],
      bills: [INSURANCE],
      setAsides: [held(1200)],
      today: '2027-02-27',
    })
    const rows = paymentRowsOf('ins', w.inputs.planned)
    expect(
      occurrenceForSetAside(INSURANCE, '2027-03-25', w.state.funding, rows),
    ).toBe('2028-03-01')
  })
})
