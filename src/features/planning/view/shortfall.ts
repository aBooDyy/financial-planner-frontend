/**
 * The "Why you're short" sheet's words: what falls short and when, why, and what the user can
 * change. It lays out the choices; it never picks one. Pure.
 */
import { daysBetween } from '#/features/planned/data/dates'
import type { PayCalendar } from '#/features/planning/data/payPeriods'
import type {
  ShortfallView,
  ShortItem,
} from '#/features/planning/data/shortfall'
import type { CurrencyCode } from '#/lib/currency'
import { dueDay, money, perPeriod, plural } from './format'

/** "in 93 days", "tomorrow", "today", "3 days ago". */
export function whenItBites(date: string, today: string): string {
  const days = daysBetween(today, date)
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days < 0) return `${plural(-days, 'day')} ago`
  return `in ${plural(days, 'day')}`
}

/** "Due Mar 14 · in 93 days · 2 later dates short too". */
export function itemWhen(item: ShortItem, today: string): string {
  const lead = item.kind === 'bill' ? 'Due' : 'Wanted by'
  return [
    `${lead} ${dueDay(item.deadline, today)}`,
    whenItBites(item.deadline, today),
    item.laterShort > 0
      ? `${plural(item.laterShort, 'later date')} short too`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The sheet's opening line. */
export function shortfallSummary(
  view: ShortfallView,
  nameOf: (item: ShortItem) => string,
  calendar: PayCalendar,
  today: string,
): string {
  const per = perPeriod(calendar)
  const overrun = view.overrun
    ? `Your plan asks for more than you earn ${per}.`
    : null
  const [first] = view.items
  const items =
    view.items.length === 0
      ? null
      : view.items.length === 1
        ? `${nameOf(first)} won’t be ready by ${dueDay(first.deadline, today)}.`
        : `${view.items.length} bills and goals won’t be ready in time. The first is due ${dueDay(first.deadline, today)}.`
  if (!overrun && !items) return 'Everything in your plan fits now.'
  return [overrun, items].filter(Boolean).join(' ')
}

/** Why the paydays before its date don't cover it. */
export function causeText(
  item: ShortItem,
  currency: CurrencyCode,
  today: string,
): string {
  const by = dueDay(item.deadline, today)
  const paydays =
    item.paydays === 1
      ? `Only one payday (${dueDay(item.firstPayday, today)}) comes`
      : `Only ${item.paydays} paydays come`
  const stillNeeds = money(item.total - item.already, currency)
  if (item.cause.kind === 'too_soon')
    return item.cause.room <= 0
      ? `${paydays} before ${by}, and none of that pay is free for it. It still needs ${stillNeeds}.`
      : `${paydays} before ${by}. Even if all of that pay went to it, it would get ${money(item.cause.room, currency)}. It still needs ${stillNeeds}.`
  const span =
    item.paydays === 1
      ? `The payday before ${by}`
      : `The ${item.paydays} paydays before ${by}`
  return `${span} bring enough, but other things are paid from them first, so only ${money(item.coming, currency)} is left for this.`
}

/** How the plan decides what is paid first, for the crowded case. */
export const ORDER_NOTE =
  'Each payday pays must-pay bills first, then must-have goals, then nice-to-haves. Within each, the earliest date goes first.'

export type ChangeTarget = 'addMoney' | 'edit' | 'income'

export type ChangeOption = {
  key: ChangeTarget
  label: string
  hint: string
}

/** The levers the user can pull for one short item, in the order they read best. */
export function changeOptions(args: {
  item: ShortItem
  name: string
  /** Money in the wallets not set aside yet, base currency. */
  free: number
  base: CurrencyCode
}): ChangeOption[] {
  const { item, name, free, base } = args
  const nice =
    item.tier === 3
      ? ' It’s nice-to-have now, so the musts are paid before it.'
      : ''
  const options: ChangeOption[] = [
    {
      key: 'addMoney',
      label: `Put money in ${name} now`,
      hint:
        free > 0
          ? `Your wallets have ${money(free, base)} that isn’t set aside yet.`
          : 'Your wallets have nothing free right now, so this needs new money.',
    },
    {
      key: 'edit',
      label: `Change ${name}`,
      hint:
        (item.kind === 'goal'
          ? 'A smaller target or a later date asks less of each payday.'
          : 'A lower amount asks less of each payday.') + nice,
    },
  ]
  if (item.cause.kind === 'too_soon')
    options.push({
      key: 'income',
      label: 'Update your income',
      hint: 'More pay before that date gives it more to work with.',
    })
  return options
}
