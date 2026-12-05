import type { TxType } from '#/features/transactions/api/types'
import { NOTE_MAX } from '#/lib/note'

export type CounterpartyRead = {
  counterparty?: string | null
  counterpartyBank?: string | null
}

/**
 * The note lines for the other party of a transfer, as the alert named them:
 * "From: AHMED ALI" on money in, "To: …" on money out, then "Bank: …".
 */
export function counterpartyLines(
  read: CounterpartyRead,
  type: TxType,
): string[] {
  const party = read.counterparty?.trim()
  const bank = read.counterpartyBank?.trim()
  const lines: string[] = []
  if (party) lines.push(`${type === 'income' ? 'From' : 'To'}: ${party}`)
  if (bank) lines.push(`Bank: ${bank}`)
  return lines
}

/** `lead` (if any) on the first line, then the counterparty lines, cut to what a note holds. */
export function composeNote(
  lead: string | null,
  read: CounterpartyRead,
  type: TxType,
): string {
  const first = lead?.trim()
  return [...(first ? [first] : []), ...counterpartyLines(read, type)]
    .join('\n')
    .slice(0, NOTE_MAX)
    .trimEnd()
}
