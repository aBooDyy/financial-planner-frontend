import { ChevronRight } from 'lucide-react'
import { Spine } from '#/features/planning/components/kit/Spine'

/** A tappable bill, goal or line with an amount: opens what it names. */
export function OwnerRow({
  name,
  color,
  amount,
  note,
  onOpen,
}: {
  name: string
  color: string
  amount: string
  note?: string
  onOpen?: () => void
}) {
  const body = (
    <>
      <Spine color={color} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-bold">{name}</span>
        {note ? (
          <span className="block truncate text-[12px] text-fp-text-3">
            {note}
          </span>
        ) : null}
      </span>
      <span className="fp-sensitive flex-none text-[13.5px] font-bold tabular-nums">
        {amount}
      </span>
      {onOpen ? (
        <ChevronRight
          aria-hidden
          size={16}
          className="flex-none text-fp-text-3 rtl:rotate-180"
        />
      ) : null}
    </>
  )
  const className =
    'flex w-full items-stretch gap-[10px] rounded-[10px] px-2 py-[7px] text-start'
  return onOpen ? (
    <button
      type="button"
      onClick={onOpen}
      className={`${className} hover:bg-fp-surface-2`}
    >
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  )
}
