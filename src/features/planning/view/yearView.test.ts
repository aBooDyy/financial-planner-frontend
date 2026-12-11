import { describe, expect, it } from 'vitest'
import type { YearMonth } from '#/features/planning/data/yearAhead'
import { bill, goal, m } from '#/features/planned/testing/fixtures'
import {
  monthBreakdown,
  monthHead,
  monthIndex,
  monthlyBillLanes,
} from './yearView'

const month = (key: string): YearMonth => ({
  month: key,
  income: 0,
  monthlyBills: { total: 0, items: [] },
  bigBills: [],
  goalTargets: [],
  setAside: { total: 0, byOwner: [] },
  fromPay: null,
})

const months = ['2026-11', '2026-12', '2027-01', '2027-02'].map(month)

describe('year ahead columns', () => {
  it('places a date in its month, before or after the window', () => {
    expect(monthIndex(months, '2026-12-15')).toBe(1)
    expect(monthIndex(months, '2026-10-30')).toBe(-1)
    expect(monthIndex(months, '2027-06-01')).toBe(4)
  })

  it('names the year under the first month and every January', () => {
    expect(monthHead(months, 0)).toEqual({ name: 'Nov', year: '2026' })
    expect(monthHead(months, 1)).toEqual({ name: 'Dec', year: null })
    expect(monthHead(months, 2)).toEqual({ name: 'Jan', year: '2027' })
  })
})

describe('monthly bill lanes', () => {
  it('gives each bill covered from a paycheck its dates in each month', () => {
    const gym = bill({
      id: 'gym',
      name: 'Gym',
      amount: m(50),
      frequency: 'weekly',
    })
    const line = (occurrence: string) => ({
      billId: 'gym',
      occurrence,
      amount: m(50),
      amountBase: m(50),
    })
    const withGym = months.map((mo) => ({ ...mo }))
    withGym[0] = {
      ...withGym[0],
      monthlyBills: {
        total: m(100),
        items: [line('2026-11-03'), line('2026-11-10')],
      },
    }
    withGym[2] = {
      ...withGym[2],
      monthlyBills: { total: m(50), items: [line('2027-01-05')] },
    }
    const lanes = monthlyBillLanes({ months: withGym, ramps: [], goals: [] }, [
      gym,
    ])
    expect(lanes).toEqual([
      {
        billId: 'gym',
        name: 'Gym',
        color: gym.color,
        sub: 'Weekly · SR 50',
        dates: [['Nov 3', 'Nov 10'], [], ['Jan 5'], []],
      },
    ])
  })
})

describe('month breakdown', () => {
  const rent = bill({ id: 'rent', name: 'Rent', amount: m(3000) })
  const insurance = bill({
    id: 'ins',
    name: 'Insurance',
    amount: m(1200),
    frequency: 'annual',
  })
  const car = goal({ id: 'car', name: 'Car', target: m(13000) })
  const rentLine = (occurrence: string) => ({
    billId: 'rent',
    occurrence,
    amount: m(3000),
    amountBase: m(3000),
  })
  const ahead = {
    months: [
      {
        ...month('2026-11'),
        income: m(10000),
        fromPay: m(10000),
        monthlyBills: { total: m(3000), items: [rentLine('2026-11-01')] },
        setAside: {
          total: m(4400),
          byOwner: [
            {
              kind: 'bill' as const,
              ownerId: 'rent',
              color: '',
              amount: m(3000),
            },
            {
              kind: 'goal' as const,
              ownerId: 'car',
              color: '',
              amount: m(1000),
            },
            {
              kind: 'bill' as const,
              ownerId: 'ins',
              color: '',
              amount: m(400),
            },
          ],
        },
      },
      {
        ...month('2026-12'),
        monthlyBills: { total: m(3000), items: [rentLine('2026-12-01')] },
        bigBills: [
          {
            billId: 'ins',
            occurrence: '2027-01-10',
            amount: m(1200),
            amountBase: m(1200),
          },
        ],
      },
    ],
    ramps: [
      {
        billId: 'ins',
        occurrence: '2027-01-10',
        from: '2026-11-25',
        amount: m(1200),
        setAside: 0,
        perPaycheck: m(400),
        byMonth: { '2026-11': m(400) },
        short: 0,
      },
    ],
    goals: [
      {
        goalId: 'car',
        from: '2026-11-25',
        finish: null,
        target: '2027-06-30',
        slips: false,
        slipsTo: null,
        paused: false,
        perPaycheck: m(1000),
        byMonth: { '2026-11': m(1000) },
      },
    ],
  }

  it('lists bills due once and saving for later apart from them', () => {
    const b = monthBreakdown(ahead, 0, [rent, insurance], [car], 'SAR')
    expect(b.income).toBe('SR 10,000')
    expect(b.due.map((r) => [r.name, r.note, r.amount])).toEqual([
      ['Rent', 'Nov 1', 'SR 3,000'],
    ])
    expect(b.paidFromIncome).toBe('SR 3,000')
    expect(b.saving.map((r) => [r.name, r.note, r.amount])).toEqual([
      ['Car', 'by Jun 2027', 'SR 1,000'],
      ['Insurance', 'for Jan 2027', 'SR 400'],
    ])
    expect(b.savingTotal).toBe('SR 1,400')
    expect(b.left).toEqual({ amount: 'SR 5,600', short: false })
  })

  it('marks a saved-up bill as paid from its savings', () => {
    const b = monthBreakdown(ahead, 1, [rent, insurance], [car], 'SAR')
    expect(b.due.map((r) => r.note)).toEqual(['Dec 1', 'Jan 10 · from savings'])
    expect(b.left).toBeNull()
  })

  it('counts what is left from the paydays the plan has, not whole bills', () => {
    const paidEarly = {
      ...ahead,
      months: [
        {
          ...ahead.months[0],
          fromPay: m(5000),
          setAside: {
            total: m(1400),
            byOwner: ahead.months[0].setAside.byOwner.filter(
              (o) => o.ownerId !== 'rent',
            ),
          },
        },
      ],
    }
    const b = monthBreakdown(paidEarly, 0, [rent, insurance], [car], 'SAR')
    expect(b.paidFromIncome).toBeNull()
    expect(b.left).toEqual({ amount: 'SR 3,600', short: false })
  })
})
