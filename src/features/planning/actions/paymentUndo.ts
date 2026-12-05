/**
 * Taking a payment back — deleted, unlinked from its bill or goal, or edited, or a payment made
 * with outside money — undoes what it did to the plan (03 §5 in reverse): what it released is
 * set aside again, and a bill's `nextDue` steps back to an occurrence the payment no longer
 * settles.
 */
import { db } from '#/db/db'
import type { LocalSetAside } from '#/db/types'
import { setBillNextDue } from '#/features/bills/data/mutations'
import { settleVaryingRow } from '#/features/planned/data/mutations'
import { reopenUnderSettled } from '#/features/planned/data/rows'
import { billOwner, goalOwner } from '#/features/planned/data/owners'
import { requestPlanRecalc } from '#/features/planned/data/recalcRequests'
import { unreleaseSetAside } from '#/features/setAsides/data/mutations'
import { isSpentOutside } from '#/features/setAsides/data/totals'
import { MoneyActionError } from './errors'

/** Whether the row's bill or goal can still hold money: open, not deleted. */
async function ownerIsOpen(row: LocalSetAside): Promise<boolean> {
  const owner = row.goalId
    ? await db.goals.get(row.goalId)
    : row.billId
      ? await db.bills.get(row.billId)
      : undefined
  return owner !== undefined && owner.deleted === 0 && owner.closedAt === null
}

async function liveWallet(walletId: string | null): Promise<boolean> {
  if (!walletId) return false
  const node = await db.balanceNodes.get(walletId)
  return (
    node !== undefined &&
    node.deleted === 0 &&
    node.kind === 'wallet' &&
    node.archivedAt === null
  )
}

/**
 * Set aside again what these payments released, by taking each release back on its own row
 * (`unreleaseSetAside`). Money whose bill or goal has since closed or gone, or whose wallet is
 * archived or gone, stays free — as closing or archiving would have left it.
 */
export async function restoreReleasedBy(
  paymentIds: ReadonlyArray<string>,
): Promise<void> {
  if (paymentIds.length === 0) return
  const ids = new Set(paymentIds)
  const released = await db.setAsides
    .filter(
      (a) =>
        a.deleted === 0 &&
        a.releasedAt !== null &&
        a.releasedById !== null &&
        ids.has(a.releasedById),
    )
    .toArray()
  for (const row of released) {
    if (!(await ownerIsOpen(row)) || !(await liveWallet(row.walletId))) continue
    await unreleaseSetAside(row.id)
  }
}

/**
 * Bill payment rows a taken-back payment may have reopened: `nextDue` steps back to each one
 * still open that comes before it (`syncBillNextDue` only ever moves forward).
 */
export async function stepNextDueBack(
  plannedIds: ReadonlyArray<string | null | undefined>,
): Promise<void> {
  for (const plannedId of plannedIds) {
    if (!plannedId) continue
    await settleVaryingRow(plannedId)
    const row = await db.plannedTransactions.get(plannedId)
    if (!row || row.deleted !== 0 || row.status !== 'open') continue
    if (row.role !== 'payment' || !row.billId) continue
    const bill = await db.bills.get(row.billId)
    if (bill && bill.deleted === 0 && row.occurrence < bill.nextDue)
      await setBillNextDue(bill.id, row.occurrence)
  }
}

/** The planned payment row of a bill occurrence, when there is one. */
async function paymentRowId(
  billId: string,
  occurrence: string,
): Promise<string | null> {
  const rows = await db.plannedTransactions
    .where('billId')
    .equals(billId)
    .toArray()
  return (
    rows.find(
      (p) =>
        p.deleted === 0 && p.role === 'payment' && p.occurrence === occurrence,
    )?.id ?? null
  )
}

/**
 * Take back a payment made with money held outside: the set-aside is live again, and a bill's
 * occurrence opens again (`nextDue` stepping back to it) once nothing else pays it.
 */
export async function takeBackOutsidePayment(id: string): Promise<void> {
  const row = await db.setAsides.get(id)
  if (!row || row.deleted !== 0 || !isSpentOutside(row))
    throw new MoneyActionError('not_found')
  if (!(await ownerIsOpen(row))) throw new MoneyActionError('closed')
  await unreleaseSetAside(id)
  if (row.billId && row.occurrence) {
    const plannedId = await paymentRowId(row.billId, row.occurrence)
    await reopenUnderSettled([plannedId])
    await stepNextDueBack([plannedId])
  }
  const owner = row.goalId
    ? goalOwner(row.goalId)
    : row.billId
      ? billOwner(row.billId)
      : null
  if (owner) requestPlanRecalc(owner, { quiet: true })
}
