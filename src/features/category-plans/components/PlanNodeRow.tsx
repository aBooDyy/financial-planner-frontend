import { X } from 'lucide-react'
import { IconChip } from '#/components/icons/IconChip'
import { Button } from '#/components/ui/button'
import type { PlanNode } from '#/features/category-plans/data/planView'
import { PlanBadge } from './PlanBadge'

type Props = {
  node: PlanNode
  isChild: boolean
  onRename: (name: string) => void
  onIcon: () => void
  onDrop: () => void
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`

/** One category of the proposed set: its icon and name are editable in place. */
export function PlanNodeRow({
  node,
  isChild,
  onRename,
  onIcon,
  onDrop,
}: Props) {
  const blank = node.name.trim() === ''
  return (
    <div
      className="flex items-start gap-[10px] border-b border-fp-border px-4 py-[10px] last:border-b-0"
      style={{ paddingInlineStart: isChild ? 52 : 16 }}
    >
      <button
        type="button"
        onClick={onIcon}
        aria-label={`Change icon for ${node.name || 'this category'}`}
        className="shrink-0 rounded-[11px] outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-fp-accent/30"
      >
        <IconChip id={node.icon} color={node.color} size={isChild ? 28 : 34} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <input
            value={node.name}
            aria-label="Name"
            aria-invalid={blank || undefined}
            placeholder="Give it a name"
            onChange={(e) => onRename(e.target.value)}
            className={`-ms-[6px] min-w-0 flex-1 truncate rounded-[8px] bg-transparent px-[6px] py-[3px] outline-none hover:bg-fp-surface-2 focus:bg-fp-surface-2 focus:ring-2 focus:ring-fp-accent/25 aria-invalid:ring-2 aria-invalid:ring-fp-danger/40 ${isChild ? 'text-[13.5px] font-semibold' : 'text-[14.5px] font-bold'}`}
          />
          {node.isNew ? <PlanBadge tone="new">New</PlanBadge> : null}
          {node.renamedFrom ? (
            <PlanBadge tone="change">Was {node.renamedFrom}</PlanBadge>
          ) : null}
        </div>
        {node.mergedFrom.length > 0 ? (
          <div className="mt-[2px] text-[12.5px] text-fp-text-2">
            Takes in {node.mergedFrom.join(', ')}
            {node.incoming > 0 ? (
              <span className="text-fp-text-3">
                {' '}
                · {plural(node.incoming, 'entry', 'entries')}
              </span>
            ) : null}
          </div>
        ) : null}
        {node.reason ? (
          <div className="mt-[2px] text-[12px] leading-[1.45] text-fp-text-3">
            {node.reason}
          </div>
        ) : null}
      </div>

      {node.canDrop ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onDrop}
          title="Don’t add this one"
          aria-label={`Don’t add ${node.name}`}
          className="h-[30px] w-[30px] shrink-0 rounded-[9px] text-fp-text-3 hover:text-fp-danger"
        >
          <X size={15} strokeWidth={2} />
        </Button>
      ) : null}
    </div>
  )
}
