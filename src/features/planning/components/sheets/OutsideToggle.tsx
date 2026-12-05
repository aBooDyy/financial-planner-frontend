import { ToggleCard } from '#/components/dialog/ToggleCard'
import { money } from '#/features/planning/view/format'
import type { CurrencyCode } from '#/lib/currency'

type Props = {
  amount: number
  /** Where it is held ("Cash at home"). */
  labels: ReadonlyArray<string>
  currency: CurrencyCode
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  consequence?: string
}

/** Pay with money set aside outside the wallets: it is used, and no transaction is recorded. */
export function OutsideToggle({
  amount,
  labels,
  currency,
  checked,
  onCheckedChange,
  consequence = 'It pays first; only the rest leaves a wallet.',
}: Props) {
  if (amount <= 0) return null
  return (
    <ToggleCard
      title={`Use ${money(amount, currency)} held outside`}
      description={`${labels.join(', ')}. ${consequence}`}
      checked={checked}
      onCheckedChange={onCheckedChange}
    />
  )
}
