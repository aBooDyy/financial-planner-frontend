import { FieldLabel } from '#/components/FieldLabel'
import { FieldMessage } from '#/components/FormRow'
import { Input } from '#/components/ui/input'
import type { LocalBalanceNode } from '#/db/types'
import { transferProblem } from '#/features/inbound-imports/data/reviewDraft'
import type { ReviewCard } from '#/features/inbound-imports/hooks/useReviewQueue'
import { TransferAccountsRow } from '#/features/transactions/components/TransferAccountsRow'
import { amountInputProps } from '#/lib/currency'

type Props = {
  card: ReviewCard
  wallets: LocalBalanceNode[]
}

/** A transfer's From · swap · To, what arrived when the destination is in another currency. */
export function ReviewTransferSides({ card, wallets }: Props) {
  const { item, draft, setField } = card
  const id = `import-${item.id}`
  const to = wallets.find((w) => w.id === draft.toWalletId)
  const from = wallets.find((w) => w.id === draft.walletId)
  const receivedIn =
    from && to?.currency && to.currency !== from.currency ? to.currency : null
  const problem = transferProblem(draft, wallets)

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="min-w-0">
        <FieldLabel>Between your wallets</FieldLabel>
        <TransferAccountsRow
          wallets={wallets}
          fromId={draft.walletId}
          toId={draft.toWalletId}
          onFrom={(walletId) => setField('walletId', walletId)}
          onTo={(walletId) => setField('toWalletId', walletId)}
          onSwap={card.swapWallets}
          invalid={!!problem && !!from && !!to && from.id === to.id}
        />
      </div>
      {receivedIn ? (
        <div className="min-w-0">
          <FieldLabel htmlFor={`${id}-received`}>
            Received ({receivedIn})
          </FieldLabel>
          <Input
            id={`${id}-received`}
            {...amountInputProps(receivedIn, draft.toAmount, (v) =>
              setField('toAmount', v),
            )}
          />
        </div>
      ) : null}
      {problem ? <FieldMessage error={problem} /> : null}
    </div>
  )
}
