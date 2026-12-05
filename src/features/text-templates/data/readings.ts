import type {
  ExtractField,
  Extraction,
  FieldReading,
} from '#/features/text-templates/api/types'
import { cardLabel } from '#/lib/cardDigits'
import { formatMoney } from '#/lib/currency'
import { parseISODate } from '#/lib/date'

export type ReadingTone = 'ok' | 'warn' | 'idle'

const PROBLEM: Record<
  ExtractField,
  Partial<Record<FieldReading['status'], string>>
> = {
  amount: {
    anchor_not_found: 'Couldn’t find the amount’s line',
    no_number: 'No number on the amount’s line',
    out_of_range: 'The number read is too large to be an amount',
    not_set: 'No amount picked',
  },
  currency: {
    anchor_not_found: 'Couldn’t find the currency’s line',
    no_currency: 'No currency found',
    not_set: 'No currency picked',
  },
  merchant: {
    anchor_not_found: 'Merchant line not found',
    not_set: 'Tag its line in step 1',
  },
}

/** One field's reading in words: its value, or what went wrong. */
export function fieldText(field: ExtractField, reading: FieldReading): string {
  if (reading.status === 'ok' || reading.status === 'heuristic')
    return reading.raw ?? ''
  return PROBLEM[field][reading.status] ?? 'Not read'
}

export const fieldTone = (reading: FieldReading): ReadingTone =>
  reading.status === 'ok' || reading.status === 'heuristic'
    ? 'ok'
    : reading.status === 'not_set'
      ? 'idle'
      : 'warn'

/** The money an extraction read, formatted in its own currency; null when incomplete. */
export const moneyText = (extraction: Extraction): string | null =>
  extraction.amount !== null && extraction.currency
    ? formatMoney(extraction.amount, extraction.currency)
    : null

/** "Dec 4, 2026" for the ISO date a message states; the ISO text when it doesn't parse. */
export function readDateText(iso: string): string {
  const day = parseISODate(iso)
  return day
    ? day.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : iso
}

export type ExtraDetailKey =
  | 'date'
  | 'card'
  | 'counterparty'
  | 'counterpartyBank'

/** What a reading found beyond the money and merchant: date, card, other party and bank. */
export function extraDetails(
  extraction: Extraction,
): { key: ExtraDetailKey; label: string; text: string }[] {
  const details: { key: ExtraDetailKey; label: string; text: string }[] = []
  if (extraction.occurredOn)
    details.push({
      key: 'date',
      label: 'Date',
      text: readDateText(extraction.occurredOn),
    })
  if (extraction.cardLastDigits)
    details.push({
      key: 'card',
      label: 'Card',
      text: `••${extraction.cardLastDigits}`,
    })
  if (extraction.counterparty)
    details.push({
      key: 'counterparty',
      label: 'From / to',
      text: extraction.counterparty,
    })
  if (extraction.counterpartyBank)
    details.push({
      key: 'counterpartyBank',
      label: 'Their bank',
      text: extraction.counterpartyBank,
    })
  return details
}

/**
 * A one-line summary for a list of samples: "SAR 38.50 · Jarir · Dec 4, 2026 · Card ••1234 ·
 * AHMED ALI · Al Rajhi Bank", or the first problem.
 */
export function extractionLine(extraction: Extraction): string {
  const money = moneyText(extraction)
  if (!money) {
    const failing = (['amount', 'currency'] as const).find(
      (f) => fieldTone(extraction.fields[f]) !== 'ok',
    )
    return failing ? fieldText(failing, extraction.fields[failing]) : 'Not read'
  }
  const parts = [money]
  if (extraction.merchant) parts.push(extraction.merchant)
  if (extraction.occurredOn) parts.push(readDateText(extraction.occurredOn))
  if (extraction.cardLastDigits)
    parts.push(cardLabel(extraction.cardLastDigits))
  if (extraction.counterparty) parts.push(extraction.counterparty)
  if (extraction.counterpartyBank) parts.push(extraction.counterpartyBank)
  return parts.join(' · ')
}

/** "Read 11 of 12 similar samples" — how well the template holds across its group. */
export function groupScore(similar: Extraction[]): {
  read: number
  total: number
} {
  return {
    read: similar.filter((e) => e.complete).length,
    total: similar.length,
  }
}
