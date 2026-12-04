import { Sparkles } from 'lucide-react'

/** While the AI works on a proposal — it can take a while, so say so. */
export function PlanThinking({ prompt }: { prompt: string }) {
  return (
    <div
      role="status"
      className="flex flex-col items-center px-2 pt-8 pb-6 text-center"
    >
      <div className="flex size-[56px] animate-pulse items-center justify-center rounded-full bg-fp-accent-soft text-fp-accent-ink">
        <Sparkles size={26} strokeWidth={2} />
      </div>
      <div className="mt-4 text-[17px] font-extrabold text-fp-text">
        Designing your categories…
      </div>
      <div className="mt-1 text-[13px] text-fp-text-2">
        This can take up to a minute.
      </div>
      <blockquote className="mt-5 max-w-[420px] border-s-2 border-fp-border-strong ps-3 text-start text-[13px] text-fp-text-3 italic">
        {prompt.trim()}
      </blockquote>
    </div>
  )
}
