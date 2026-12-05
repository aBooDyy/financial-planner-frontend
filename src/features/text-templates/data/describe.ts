import type {
  AnchoredTemplate,
  ExtractionTemplate,
  PatternsTemplate,
  TemplateLabel,
} from '#/features/text-templates/api/types'
import { describeLabel } from './labels'

const sameLabel = (a: TemplateLabel | null, b: TemplateLabel | null) =>
  a?.text === b?.text && a?.offset === b?.offset

/**
 * What the template reads and where, in words:
 * "Reads amount below “amount”, currency, merchant after “at”". The currency is only placed
 * when it is found somewhere other than the amount.
 */
export function describeTemplate(template: ExtractionTemplate | null): string {
  if (!template) return 'Nothing to read yet'
  return template.kind === 'patterns'
    ? describePatterns(template)
    : describeAnchored(template)
}

/** "AI pattern reads amount, currency, merchant, date, card" — or "always SAR" for a fixed one. */
function describePatterns(template: PatternsTemplate): string {
  const parts = [
    'amount',
    template.currency.mode === 'fixed'
      ? `always ${template.currency.code}`
      : 'currency',
  ]
  if (template.merchant) parts.push('merchant')
  if (template.date) parts.push('date')
  if (template.card) parts.push('card')
  if (template.counterparty) parts.push('other party')
  if (template.counterpartyBank) parts.push('their bank')
  return `AI pattern reads ${parts.join(', ')}`
}

function describeAnchored(template: AnchoredTemplate): string {
  const { amount, currency, merchant } = template
  const parts = [`amount ${describeLabel(amount.label)}`]
  parts.push(
    currency.mode === 'fixed'
      ? `always ${currency.code}`
      : sameLabel(currency.label, amount.label)
        ? 'currency'
        : `currency ${describeLabel(currency.label)}`,
  )
  if (merchant) parts.push(`merchant ${describeLabel(merchant.label)}`)
  return `Reads ${parts.join(', ')}`
}
