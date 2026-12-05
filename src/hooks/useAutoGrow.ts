import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Sizes a textarea to its text on every change; its own `rows` sets the floor and a CSS
 * max-height the ceiling, past which it scrolls.
 */
export function useAutoGrow(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
) {
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const borders = el.offsetHeight - el.clientHeight
    el.style.height = `${el.scrollHeight + borders}px`
  }, [ref, value])
}
