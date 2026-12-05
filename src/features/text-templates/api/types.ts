import { fromWireCurrencyOrNull } from '#/lib/currency'
import type { CurrencyCode } from '#/lib/currency'

/**
 * A template is how a rule reads lines of text — an email's body, a forwarded SMS — learned by
 * the server from the values the user tapped on a sample. Internal values are lowercase; the
 * wire is the backend's UPPER_SNAKE name, translated only here.
 */
export type DecimalStyleWire = 'AUTO' | 'DOT' | 'COMMA'
export type CurrencyModeWire = 'FROM_EMAIL' | 'FIXED'
export type ReadingStatusWire =
  | 'OK'
  | 'ANCHOR_NOT_FOUND'
  | 'NO_NUMBER'
  | 'OUT_OF_RANGE'
  | 'NO_CURRENCY'
  | 'HEURISTIC'
  | 'NOT_SET'
export type LabelSourceWire = 'PICKED' | 'SAME_LINE' | 'NEARBY' | 'KEYWORDS'

const lower = <T extends string>(w: string): T => w.toLowerCase() as T
const upper = <T extends string>(v: string): T => v.toUpperCase() as T

/** What a template reads: the lines a tap lands on. */
export type TextSample = { bodyLines: string[] }

export type DecimalStyle = 'auto' | 'dot' | 'comma'
/** `from_email` reads the currency from the sample's own lines, whatever they came from. */
export type CurrencyMode = 'from_email' | 'fixed'

/**
 * The words a value is found by, and where it sits from them: `offset` lines after the label's
 * line (0 = on the same line, after the label).
 */
export type TemplateLabel = { text: string; offset: number }

export type AmountSpec = {
  /** Null reads the amount by keywords alone. */
  label: TemplateLabel | null
  /** Which number on the value line; null reads the one next to the currency. */
  numberIndex: number | null
  decimal: DecimalStyle
}

export type CurrencySpec =
  | {
      mode: 'from_email'
      label: TemplateLabel | null
      code: CurrencyCode | null
    }
  | { mode: 'fixed'; code: CurrencyCode }

/** How a rule reads a sample, learned from the user's picks on it. */
export type AnchoredTemplate = {
  kind: 'anchored_lines'
  amount: AmountSpec
  currency: CurrencySpec
  merchant: { label: TemplateLabel } | null
}

export type DateOrder = 'dmy' | 'mdy' | 'ymd'

/**
 * How a rule reads a sample, written by the AI from sample messages: one regular expression per
 * field, its first group the value. `aliases` maps a word the sender writes (`SR`) to a code.
 */
export type PatternsTemplate = {
  kind: 'patterns'
  amount: { pattern: string; decimal: DecimalStyle }
  currency:
    | {
        mode: 'from_email'
        pattern: string
        aliases: Record<string, CurrencyCode>
        code: CurrencyCode | null
      }
    | { mode: 'fixed'; code: CurrencyCode }
  merchant: { pattern: string } | null
  date: { pattern: string; order: DateOrder } | null
  /** The last digits of the card or account the message names. */
  card: { pattern: string } | null
  /** The other party of a transfer, and their bank. */
  counterparty: { pattern: string } | null
  counterpartyBank: { pattern: string } | null
}

export type ExtractionTemplate = AnchoredTemplate | PatternsTemplate

export type ReadingStatus = Lowercase<ReadingStatusWire>

export type FieldReading = {
  status: ReadingStatus
  raw: string | null
  /** Index into the sample's lines. */
  line: number | null
}

export type ExtractField = 'amount' | 'currency' | 'merchant'

export type Extraction = {
  /** Minor units of `currency`; null unless both were read. */
  amount: number | null
  currency: CurrencyCode | null
  merchant: string | null
  /** The ISO date the message itself states, when the template reads one. */
  occurredOn?: string | null
  complete: boolean
  fields: Record<ExtractField, FieldReading>
  /** How the date was read; absent from servers that predate it. */
  dateReading?: FieldReading | null
  /** The last digits of the card or account the message names, when the template reads them. */
  cardLastDigits?: string | null
  cardReading?: FieldReading | null
  /** The other party of a transfer and their bank, when the template reads them. */
  counterparty?: string | null
  counterpartyReading?: FieldReading | null
  counterpartyBank?: string | null
  counterpartyBankReading?: FieldReading | null
}

/**
 * The value the user tapped: a whole line, or a span inside it. `labelLine` is the line the
 * user says labels it; left out, the server finds the label itself.
 */
export type FieldPick = {
  line: number
  start?: number
  end?: number
  labelLine?: number
}

export type FieldPicks = {
  amount: FieldPick | null
  currency: FieldPick | null
  merchant: FieldPick | null
}

export type LearnOptions = {
  decimal: DecimalStyle
  currency: { mode: CurrencyMode; code: CurrencyCode | null }
}

/** The taps and options a template is learned from, on a sample and its look-alikes. */
export type LearnRequest<TSample extends TextSample = TextSample> = {
  sample: TSample
  picks: FieldPicks & { amount: FieldPick }
  options: LearnOptions
  similar: TSample[]
}

export type LabelSource = Lowercase<LabelSourceWire>

/** How the learned rule finds one field on the sample. */
export type LearnedLabel = {
  /** The label's line in the sample; null (with `text` and `offset`) when read by keywords. */
  line: number | null
  /** The label as the sample writes it. */
  text: string | null
  offset: number | null
  source: LabelSource
  /** Reading the sample again with the rule gives back what was tapped. */
  verified: boolean
}

/** Null for a field that was not tapped, or a fixed currency. */
export type LearnedLabels = Record<ExtractField, LearnedLabel | null>

/** What a learn answers that every caller reads: the template, its labels, the sample read. */
export type Learned = {
  template: ExtractionTemplate
  reading: Extraction
  labels: LearnedLabels
}

// --- Wire -----------------------------------------------------------------------------

export type TemplateLabelWire = { text: string; offset: number }

export type AnchoredTemplateWire = {
  kind: 'anchored_lines'
  amount: {
    label: TemplateLabelWire | null
    number_index: number | null
    decimal: DecimalStyleWire
  }
  currency:
    | {
        mode: 'FROM_EMAIL'
        label: TemplateLabelWire | null
        code: string | null
      }
    | { mode: 'FIXED'; code: string }
  merchant: { label: TemplateLabelWire } | null
}

export type PatternsTemplateWire = {
  kind: 'patterns'
  amount: { pattern: string; decimal: DecimalStyleWire }
  currency:
    | {
        mode: 'FROM_EMAIL'
        pattern: string
        aliases: Record<string, string>
        code: string | null
      }
    | { mode: 'FIXED'; code: string }
  merchant: { pattern: string } | null
  date: { pattern: string; order: 'DMY' | 'MDY' | 'YMD' } | null
  card?: { pattern: string } | null
  counterparty?: { pattern: string } | null
  counterparty_bank?: { pattern: string } | null
}

export type TemplateWire = AnchoredTemplateWire | PatternsTemplateWire

export type FieldReadingWire = {
  status: ReadingStatusWire
  raw: string | null
  line: number | null
}

export type ExtractionWire = {
  amount: number | null
  currency: string | null
  merchant: string | null
  occurred_on?: string | null
  card_last_digits?: string | null
  counterparty?: string | null
  counterparty_bank?: string | null
  complete: boolean
  fields: Record<ExtractField, FieldReadingWire> & {
    date?: FieldReadingWire
    card?: FieldReadingWire
    counterparty?: FieldReadingWire
    counterparty_bank?: FieldReadingWire
  }
}

export type FieldPickWire = {
  line: number
  start?: number
  end?: number
  label_line: number | null
}

export type FieldPicksWire = {
  amount: FieldPickWire
  currency: FieldPickWire | null
  merchant: FieldPickWire | null
}

export type LearnOptionsWire = {
  decimal: DecimalStyleWire
  currency: { mode: CurrencyModeWire; code: string | null }
}

export type LearnedLabelWire = {
  line: number | null
  text: string | null
  offset: number | null
  source: LabelSourceWire
  verified: boolean
}

export type LearnedWire = {
  template: TemplateWire
  reading: ExtractionWire
  labels: Record<ExtractField, LearnedLabelWire | null>
}

// --- Mappers --------------------------------------------------------------------------

const toLabel = (w: TemplateLabelWire): TemplateLabel => ({
  text: w.text,
  offset: w.offset,
})

const toLabelOrNull = (w: TemplateLabelWire | null): TemplateLabel | null =>
  w ? toLabel(w) : null

const toLabelWire = (l: TemplateLabel): TemplateLabelWire => ({
  text: l.text,
  offset: l.offset,
})

const toLabelWireOrNull = (
  l: TemplateLabel | null,
): TemplateLabelWire | null => (l ? toLabelWire(l) : null)

const toAnchored = (w: AnchoredTemplateWire): AnchoredTemplate => ({
  kind: 'anchored_lines',
  amount: {
    label: toLabelOrNull(w.amount.label),
    numberIndex: w.amount.number_index,
    decimal: lower<DecimalStyle>(w.amount.decimal),
  },
  currency:
    w.currency.mode === 'FIXED'
      ? { mode: 'fixed', code: w.currency.code }
      : {
          mode: 'from_email',
          label: toLabelOrNull(w.currency.label),
          code: fromWireCurrencyOrNull(w.currency.code),
        },
  merchant: w.merchant ? { label: toLabel(w.merchant.label) } : null,
})

const toAnchoredWire = (t: AnchoredTemplate): AnchoredTemplateWire => ({
  kind: 'anchored_lines',
  amount: {
    label: toLabelWireOrNull(t.amount.label),
    number_index: t.amount.numberIndex,
    decimal: upper<DecimalStyleWire>(t.amount.decimal),
  },
  currency:
    t.currency.mode === 'fixed'
      ? { mode: 'FIXED', code: t.currency.code }
      : {
          mode: 'FROM_EMAIL',
          label: toLabelWireOrNull(t.currency.label),
          code: t.currency.code,
        },
  merchant: t.merchant ? { label: toLabelWire(t.merchant.label) } : null,
})

const toAliases = (
  aliases: Record<string, string>,
): Record<string, CurrencyCode> => {
  const out: Record<string, CurrencyCode> = {}
  for (const [word, code] of Object.entries(aliases)) {
    const known = fromWireCurrencyOrNull(code)
    if (known) out[word] = known
  }
  return out
}

const toPatterns = (w: PatternsTemplateWire): PatternsTemplate => ({
  kind: 'patterns',
  amount: {
    pattern: w.amount.pattern,
    decimal: lower<DecimalStyle>(w.amount.decimal),
  },
  currency:
    w.currency.mode === 'FIXED'
      ? { mode: 'fixed', code: w.currency.code }
      : {
          mode: 'from_email',
          pattern: w.currency.pattern,
          aliases: toAliases(w.currency.aliases),
          code: fromWireCurrencyOrNull(w.currency.code),
        },
  merchant: w.merchant ? { pattern: w.merchant.pattern } : null,
  date: w.date
    ? { pattern: w.date.pattern, order: lower<DateOrder>(w.date.order) }
    : null,
  card: w.card ? { pattern: w.card.pattern } : null,
  counterparty: w.counterparty ? { pattern: w.counterparty.pattern } : null,
  counterpartyBank: w.counterparty_bank
    ? { pattern: w.counterparty_bank.pattern }
    : null,
})

const toPatternsWire = (t: PatternsTemplate): PatternsTemplateWire => ({
  kind: 'patterns',
  amount: {
    pattern: t.amount.pattern,
    decimal: upper<DecimalStyleWire>(t.amount.decimal),
  },
  currency:
    t.currency.mode === 'fixed'
      ? { mode: 'FIXED', code: t.currency.code }
      : {
          mode: 'FROM_EMAIL',
          pattern: t.currency.pattern,
          aliases: { ...t.currency.aliases },
          code: t.currency.code,
        },
  merchant: t.merchant ? { pattern: t.merchant.pattern } : null,
  date: t.date
    ? {
        pattern: t.date.pattern,
        order: upper<'DMY' | 'MDY' | 'YMD'>(t.date.order),
      }
    : null,
  card: t.card ? { pattern: t.card.pattern } : null,
  counterparty: t.counterparty ? { pattern: t.counterparty.pattern } : null,
  counterparty_bank: t.counterpartyBank
    ? { pattern: t.counterpartyBank.pattern }
    : null,
})

export const toTemplate = (w: TemplateWire): ExtractionTemplate =>
  w.kind === 'patterns' ? toPatterns(w) : toAnchored(w)

export const toTemplateWire = (t: ExtractionTemplate): TemplateWire =>
  t.kind === 'patterns' ? toPatternsWire(t) : toAnchoredWire(t)

const toReading = (w: FieldReadingWire): FieldReading => ({
  status: lower<ReadingStatus>(w.status),
  raw: w.raw,
  line: w.line,
})

export const toExtraction = (w: ExtractionWire): Extraction => ({
  amount: w.amount,
  currency: fromWireCurrencyOrNull(w.currency),
  merchant: w.merchant,
  occurredOn: w.occurred_on ?? null,
  complete: w.complete,
  fields: {
    amount: toReading(w.fields.amount),
    currency: toReading(w.fields.currency),
    merchant: toReading(w.fields.merchant),
  },
  dateReading: w.fields.date ? toReading(w.fields.date) : null,
  cardLastDigits: w.card_last_digits ?? null,
  cardReading: w.fields.card ? toReading(w.fields.card) : null,
  counterparty: w.counterparty ?? null,
  counterpartyReading: w.fields.counterparty
    ? toReading(w.fields.counterparty)
    : null,
  counterpartyBank: w.counterparty_bank ?? null,
  counterpartyBankReading: w.fields.counterparty_bank
    ? toReading(w.fields.counterparty_bank)
    : null,
})

export const toPickWire = (p: FieldPick): FieldPickWire => ({
  line: p.line,
  ...(p.start !== undefined && p.end !== undefined
    ? { start: p.start, end: p.end }
    : {}),
  label_line: p.labelLine ?? null,
})

const toPickWireOrNull = (p: FieldPick | null): FieldPickWire | null =>
  p ? toPickWire(p) : null

export const toPicksWire = (picks: LearnRequest['picks']): FieldPicksWire => ({
  amount: toPickWire(picks.amount),
  currency: toPickWireOrNull(picks.currency),
  merchant: toPickWireOrNull(picks.merchant),
})

export const toLearnOptionsWire = (o: LearnOptions): LearnOptionsWire => ({
  decimal: upper<DecimalStyleWire>(o.decimal),
  currency: {
    mode: upper<CurrencyModeWire>(o.currency.mode),
    code: o.currency.code,
  },
})

const toLearnedLabel = (w: LearnedLabelWire | null): LearnedLabel | null =>
  w
    ? {
        line: w.line,
        text: w.text,
        offset: w.offset,
        source: lower<LabelSource>(w.source),
        verified: w.verified,
      }
    : null

export const toLearned = (w: LearnedWire): Learned => ({
  template: toTemplate(w.template),
  reading: toExtraction(w.reading),
  labels: {
    amount: toLearnedLabel(w.labels.amount),
    currency: toLearnedLabel(w.labels.currency),
    merchant: toLearnedLabel(w.labels.merchant),
  },
})

// --- AI-written templates -------------------------------------------------------------

/** The currency the AI should read, or the one every message is booked in. */
export type AiCurrency = LearnOptions['currency']

/** A template the AI wrote from sample messages, read back over every one of them. */
export type AiLearned = {
  template: ExtractionTemplate
  /** One per sample, in the order they were sent. */
  readings: Extraction[]
  /** Which samples the AI saw; the rest were look-alikes that only checked its pattern. */
  sent: number[]
  notes: string | null
}

export type AiCurrencyWire = { mode: CurrencyModeWire; code: string | null }

export type AiLearnedWire = {
  template: TemplateWire
  readings: ExtractionWire[]
  sent: number[]
  notes: string | null
}

export const toAiCurrencyWire = (c: AiCurrency): AiCurrencyWire => ({
  mode: upper<CurrencyModeWire>(c.mode),
  code: c.mode === 'fixed' ? c.code : null,
})

export const toAiLearned = (w: AiLearnedWire): AiLearned => ({
  template: toTemplate(w.template),
  readings: w.readings.map(toExtraction),
  sent: [...w.sent],
  notes: w.notes?.trim() || null,
})
