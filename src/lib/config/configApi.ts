import { http } from '#/lib/http'
import { BUNDLED_CONFIG } from './bundledConfig'
import type { AppConfig, CurrencyMeta } from './appConfig'

/**
 * The wire boundary for `GET /config`. Rates arrive as decimal strings for the same reason
 * money does — a float on the wire is a rounding bug waiting to happen — and are parsed to
 * numbers here, once.
 */

type CurrencyWire = {
  code: string
  name: string
  symbol: string
  minor_unit: number
}

type ConfigLimitsWire = {
  import_max_rows: number
  import_max_bytes: number
  email_sync_max_lookback_days: number
  email_sync_max_limit: number
  email_rules_max?: number
  email_rule_samples_max?: number
  email_rule_senders_max?: number
  email_rule_terms_max?: number
  transaction_bulk_max: number
  integration_keys_max: number
  integration_rules_max: number
  integration_payload_max_bytes: number
  planned_bulk_max?: number
  planned_max?: number
  set_aside_batch_max?: number
  safe_horizon_days_min?: number
  safe_horizon_days_max?: number
  ai_prompt_max?: number
  ai_template_samples_max?: number
}

export type ConfigWire = {
  version: string
  currencies: CurrencyWire[]
  default_rates: Record<string, string>
  default_base_currency: string
  limits: ConfigLimitsWire
  integrations?: { webhook_url: string | null; webhook_path: string }
  ai?: { category_plans: boolean; rule_templates?: boolean }
}

const toCurrency = (w: CurrencyWire): CurrencyMeta => ({
  code: w.code,
  name: w.name,
  symbol: w.symbol,
  minorUnit: w.minor_unit,
})

const toRates = (wire: Record<string, string>): Record<string, number> => {
  const rates: Record<string, number> = {}
  for (const [code, value] of Object.entries(wire)) {
    const rate = Number(value)
    // An unusable rate is dropped rather than kept as NaN: conversion then falls back to
    // the unknown-pair behaviour instead of poisoning every amount it touches.
    if (Number.isFinite(rate) && rate > 0) rates[code] = rate
  }
  return rates
}

export const toAppConfig = (w: ConfigWire): AppConfig => {
  if (!Array.isArray(w.currencies) || w.currencies.length === 0) {
    throw new Error('config: empty currency table')
  }
  return {
    version: w.version,
    currencies: w.currencies.map(toCurrency),
    rates: toRates(w.default_rates),
    defaultBaseCurrency: w.default_base_currency,
    limits: {
      importMaxRows: w.limits.import_max_rows,
      importMaxBytes: w.limits.import_max_bytes,
      emailSyncMaxLookbackDays: w.limits.email_sync_max_lookback_days,
      emailSyncMaxLimit: w.limits.email_sync_max_limit,
      emailRulesMax:
        w.limits.email_rules_max ?? BUNDLED_CONFIG.limits.emailRulesMax,
      emailRuleSamplesMax:
        w.limits.email_rule_samples_max ??
        BUNDLED_CONFIG.limits.emailRuleSamplesMax,
      emailRuleSendersMax:
        w.limits.email_rule_senders_max ??
        BUNDLED_CONFIG.limits.emailRuleSendersMax,
      emailRuleTermsMax:
        w.limits.email_rule_terms_max ??
        BUNDLED_CONFIG.limits.emailRuleTermsMax,
      transactionBulkMax: w.limits.transaction_bulk_max,
      integrationKeysMax: w.limits.integration_keys_max,
      integrationRulesMax: w.limits.integration_rules_max,
      integrationPayloadMaxBytes: w.limits.integration_payload_max_bytes,
      // Older servers do not publish these; the bundled floor stands in.
      plannedBulkMax:
        w.limits.planned_bulk_max ?? BUNDLED_CONFIG.limits.plannedBulkMax,
      plannedMax: w.limits.planned_max ?? BUNDLED_CONFIG.limits.plannedMax,
      setAsideBatchMax:
        w.limits.set_aside_batch_max ?? BUNDLED_CONFIG.limits.setAsideBatchMax,
      safeHorizonDaysMin:
        w.limits.safe_horizon_days_min ??
        BUNDLED_CONFIG.limits.safeHorizonDaysMin,
      safeHorizonDaysMax:
        w.limits.safe_horizon_days_max ??
        BUNDLED_CONFIG.limits.safeHorizonDaysMax,
      aiPromptMax: w.limits.ai_prompt_max ?? BUNDLED_CONFIG.limits.aiPromptMax,
      aiTemplateSamplesMax:
        w.limits.ai_template_samples_max ??
        BUNDLED_CONFIG.limits.aiTemplateSamplesMax,
    },
    integrations: w.integrations
      ? {
          webhookUrl: w.integrations.webhook_url,
          webhookPath: w.integrations.webhook_path,
        }
      : BUNDLED_CONFIG.integrations,
    ai: w.ai
      ? {
          categoryPlans: w.ai.category_plans,
          ruleTemplates: w.ai.rule_templates ?? false,
        }
      : BUNDLED_CONFIG.ai,
  }
}

export const configApi = {
  get: (): Promise<AppConfig> =>
    http.get<ConfigWire>('/config').then(toAppConfig),
}
