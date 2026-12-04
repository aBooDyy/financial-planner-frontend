import { describe, expect, it } from 'vitest'
import {
  isAdjustment,
  isCashflow,
  isTransferLeg,
  toBudget,
  toTransaction,
  toWirePeriod,
  toWireTransactionType,
} from './types'
import type { BudgetWire, TransactionType, TransactionWire } from './types'

const aTxWire = (currency: string): TransactionWire => ({
  id: 't1',
  type: 'SPEND',
  amount: 4500,
  currency,
  category_id: 'cat-food',
  wallet_id: 'w1',
  goal_id: null,
  merchant_id: null,
  date: '2026-09-01',
  note: null,
  source: null,
  transfer_id: null,
  created_at: '2026-09-01T00:00:00Z',
  updated_at: '2026-09-01T00:00:00Z',
  version: 'v1',
})

const aBudgetWire = (currency: string): BudgetWire => ({
  id: 'b1',
  scope_type: 'CATEGORY',
  category_id: 'cat-food',
  wallet_id: null,
  period: 'MONTHLY',
  custom_days: null,
  limit_amount: 100000,
  currency,
  created_at: '2026-09-01T00:00:00Z',
  updated_at: '2026-09-01T00:00:00Z',
  version: 'v1',
})

describe('spending mappers', () => {
  it('maps the category and wallet refs a budget scope carries', () => {
    expect(toBudget(aBudgetWire('SAR'))).toMatchObject({
      scopeType: 'category',
      categoryId: 'cat-food',
      walletId: null,
    })
    expect(
      toBudget({
        ...aBudgetWire('SAR'),
        scope_type: 'WALLET',
        category_id: null,
        wallet_id: 'w1',
      }),
    ).toMatchObject({ scopeType: 'wallet', categoryId: null, walletId: 'w1' })
  })

  it('maps the per-paycheck period and the leave-out-bills choice', () => {
    expect(
      toBudget({
        ...aBudgetWire('SAR'),
        period: 'PAYCHECK',
        excludes_bills: true,
      }),
    ).toMatchObject({ period: 'paycheck', excludesBills: true })
    expect(toWirePeriod('paycheck')).toBe('PAYCHECK')
    // An older server leaves the field out: it reads as off.
    expect(toBudget(aBudgetWire('SAR')).excludesBills).toBe(false)
    expect(toBudget(aBudgetWire('SAR')).inPlan).toBe(false)
  })

  it('maps the card digits an import carried, and none on a manual entry', () => {
    expect(
      toTransaction({ ...aTxWire('SAR'), card_last_digits: '4471' })
        .cardLastDigits,
    ).toBe('4471')
    expect(toTransaction(aTxWire('SAR')).cardLastDigits).toBeNull()
  })

  it('accepts any ISO code the config lists', () => {
    expect(toTransaction(aTxWire('JPY')).currency).toBe('JPY')
    expect(toBudget(aBudgetWire('KWD')).currency).toBe('KWD')
  })

  it('maps a transfer leg with its link and no category', () => {
    const leg = toTransaction({
      ...aTxWire('SAR'),
      type: 'TRANSFER_IN',
      category_id: null,
      transfer_id: 'tr1',
    })
    expect(leg).toMatchObject({
      type: 'transfer_in',
      categoryId: null,
      transferId: 'tr1',
    })
  })

  it('maps a balance adjustment both ways with no category', () => {
    const row = toTransaction({
      ...aTxWire('SAR'),
      type: 'ADJUSTMENT_OUT',
      category_id: null,
    })
    expect(row).toMatchObject({
      type: 'adjustment_out',
      categoryId: null,
    })
    expect(toWireTransactionType('adjustment_in')).toBe('ADJUSTMENT_IN')
    expect(toWireTransactionType('adjustment_out')).toBe('ADJUSTMENT_OUT')
  })

  it('tells cash flow, transfer legs and adjustments apart', () => {
    const all: TransactionType[] = [
      'spend',
      'income',
      'transfer_out',
      'transfer_in',
      'adjustment_in',
      'adjustment_out',
    ]
    expect(all.filter(isCashflow)).toEqual(['spend', 'income'])
    expect(all.filter(isTransferLeg)).toEqual(['transfer_out', 'transfer_in'])
    expect(all.filter(isAdjustment)).toEqual([
      'adjustment_in',
      'adjustment_out',
    ])
  })

  it('rejects an unknown currency code', () => {
    expect(() => toTransaction(aTxWire('XXX'))).toThrow(/XXX/)
    expect(() => toBudget(aBudgetWire('XXX'))).toThrow()
  })
})
