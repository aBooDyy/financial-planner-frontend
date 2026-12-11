import { describe, expect, it } from 'vitest'
import type { OccurrenceSaving } from '#/features/planning/data/occurrenceSaving'
import { m } from '#/features/planned/testing/fixtures'
import { goalSavingView, occurrenceSavingView } from './savingView'

const calendar = { kind: 'month' as const, perYear: 12 }
const base: OccurrenceSaving = {
  occurrence: '2027-03-01',
  amount: m(1200),
  saved: m(200),
  fromOthers: 0,
  othersLabels: [],
  planned: m(1000),
  short: 0,
  next: { date: '2026-12-25', amount: m(333) },
  lastOn: '2027-02-25',
  expected: m(480),
}

describe('occurrence saving view', () => {
  it('paces only your own part when someone else covers some of it', () => {
    const v = occurrenceSavingView(
      {
        ...base,
        saved: m(1080),
        fromOthers: m(600),
        othersLabels: ['Dad'],
        planned: m(120),
      },
      'SAR',
      calendar,
      '2026-12-02',
      false,
    )
    expect(v.chip).toEqual({ tone: 'blue', label: 'On track' })
    expect(v.lines[0]).toBe('SR 600 is covered by Dad, so your part is SR 600.')
  })

  it('names the payment, its pace against the plan and what is next', () => {
    const v = occurrenceSavingView(base, 'SAR', calendar, '2026-12-02', false)
    expect(v.title).toBe('This payment · Mar 1, 2027')
    expect(v.when).toBe('Due in 89 days')
    expect(v.figure).toBe('SR 200 of SR 1,200')
    expect(v.chip).toEqual({ tone: 'warn', label: 'SR 280 behind' })
    expect(v.lines).toEqual([
      'SR 1,000 still to set aside before Mar 1, 2027.',
      'Next SR 333 on Dec 25, then a month until Feb 25.',
      'The plan had SR 480 set aside by today.',
    ])
    expect(v.fill).toEqual({
      saved: 1 / 6,
      planned: 5 / 6,
      short: 0,
      expected: 0.4,
    })
  })

  it('says when it is ahead', () => {
    const v = occurrenceSavingView(
      { ...base, saved: m(600), planned: m(600) },
      'SAR',
      calendar,
      '2026-12-02',
      false,
    )
    expect(v.chip).toEqual({ tone: 'ok', label: 'SR 120 ahead' })
  })

  it('shows what the plan cannot cover', () => {
    const v = occurrenceSavingView(
      { ...base, planned: m(700), short: m(300), expected: null },
      'SAR',
      calendar,
      '2026-12-02',
      false,
    )
    expect(v.chip).toEqual({ tone: 'danger', label: 'SR 300 short' })
    expect(v.fill.short).toBeCloseTo(0.25)
  })

  it('calls a later payment saving early', () => {
    const v = occurrenceSavingView(
      { ...base, occurrence: '2028-03-01', expected: null },
      'SAR',
      calendar,
      '2027-02-27',
      true,
    )
    expect(v.title).toBe('Next payment · Mar 1, 2028')
    expect(v.when).toBeNull()
    expect(v.chip).toEqual({ tone: 'blue', label: 'Saving early' })
  })

  it('is ready once fully set aside', () => {
    const v = occurrenceSavingView(
      { ...base, saved: m(1200), planned: 0, next: null, lastOn: null },
      'SAR',
      calendar,
      '2027-02-27',
      false,
    )
    expect(v.chip).toEqual({ tone: 'ok', label: 'Fully set aside' })
    expect(v.lines).toEqual(['Ready for Mar 1.'])
  })
})

describe('goal saving view', () => {
  const status = {
    progress: m(5500),
    target: m(13000),
    state: 'saving_up' as const,
    slipsTo: null,
    shortBy: 0,
    finish: '2027-08-25',
  }

  it('says how far ahead of the stored plan it is', () => {
    const v = goalSavingView(status, m(7500), -m(500), '2027-09-30', 'SAR')
    expect(v.pace).toEqual({ tone: 'ok', label: 'SR 500 ahead of plan' })
    expect(v.fill.expected).toBeCloseTo(5000 / 13000)
    expect(v.lines).toEqual([
      'SR 7,500 to go by Sep 2027.',
      'At this pace it gets there in Aug 2027.',
      'The plan had SR 5,000 saved by today.',
    ])
  })

  it('has no pace without a stored plan', () => {
    const v = goalSavingView(status, m(7500), null, null, 'SAR')
    expect(v.pace).toBeNull()
    expect(v.fill.expected).toBeNull()
  })
})
