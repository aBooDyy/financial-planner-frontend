// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AiLearned } from '#/features/text-templates/api/types'
import { ApiError } from '#/lib/apiError'
import { useAiTemplate } from './useAiTemplate'

const RESULT = {
  template: null as never,
  readings: [],
  sent: [0],
  notes: null,
} satisfies AiLearned

const FIXED = { mode: 'fixed' as const, code: 'SAR' }

describe('useAiTemplate', () => {
  it('asks with the examples and hands the answer on', async () => {
    const call = vi.fn().mockResolvedValue(RESULT)
    const onLearned = vi.fn()
    const { result } = renderHook(() => useAiTemplate(call, onLearned))
    await act(() => result.current.run(['one', 'two'], FIXED))
    expect(call).toHaveBeenCalledWith(['one', 'two'], FIXED)
    expect(onLearned).toHaveBeenCalledWith(RESULT)
    expect(result.current.answer?.samples).toEqual(['one', 'two'])
    expect(result.current.pending).toBe(false)
  })

  it('says why it failed, and keeps the rule as it was', async () => {
    const call = vi
      .fn()
      .mockRejectedValue(
        new ApiError({
          status: 502,
          code: 'ai.template_unverified',
          message: 'x',
        }),
      )
    const onLearned = vi.fn()
    const { result } = renderHook(() => useAiTemplate(call, onLearned))
    await act(() => result.current.run(['one'], FIXED))
    expect(result.current.error).toMatch(/fewer examples/)
    expect(onLearned).not.toHaveBeenCalled()
  })

  it('drops an answer that a reset made stale', async () => {
    let resolve: (value: AiLearned) => void = () => undefined
    const call = vi.fn(() => new Promise<AiLearned>((done) => (resolve = done)))
    const onLearned = vi.fn()
    const { result } = renderHook(() => useAiTemplate(call, onLearned))
    let running: Promise<void> = Promise.resolve()
    act(() => {
      running = result.current.run(['one'], FIXED)
    })
    expect(result.current.pending).toBe(true)
    act(() => result.current.reset())
    await act(async () => {
      resolve(RESULT)
      await running
    })
    expect(onLearned).not.toHaveBeenCalled()
    expect(result.current.answer).toBeNull()
  })
})
