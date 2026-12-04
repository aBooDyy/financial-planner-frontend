// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from '#/db/db'
import {
  defaultCatalog,
  defaultCategoryRows,
} from '#/features/categories/__fixtures__/categories'
import {
  catId,
  identityPlan,
  mergeIntoNew,
  planItem,
} from '#/features/category-plans/__fixtures__/plans'
import type { CategoryPlan } from '#/features/category-plans/api/types'
import { useAppConfigStore } from '#/lib/config/appConfig'
import { BUNDLED_CONFIG } from '#/lib/config/bundledConfig'

const planning = vi.hoisted(() => ({
  proposePlan: vi.fn(),
  applyPlan: vi.fn(),
}))
vi.mock('#/features/category-plans/data/applyPlan', () => planning)

const { RedesignWithAi } = await import('./RedesignWithAi')

vi.setConfig({ testTimeout: 20000 })

beforeAll(async () => {
  await db.categories.bulkPut(defaultCategoryRows())
  window.matchMedia = (query: string) =>
    ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as MediaQueryList
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Element.prototype.scrollIntoView = () => {}
  Element.prototype.hasPointerCapture = () => false
})

afterEach(() => {
  cleanup()
  planning.proposePlan.mockReset()
  planning.applyPlan.mockReset()
})

const withAi = (on: boolean) =>
  useAppConfigStore.setState({
    config: {
      ...BUNDLED_CONFIG,
      ai: { categoryPlans: on, ruleTemplates: false },
    },
  })

const proposal = (): CategoryPlan => ({
  ...mergeIntoNew(
    identityPlan(defaultCatalog()),
    defaultCatalog(),
    [catId('dining')],
    planItem('food', { name: 'Food & drink', reason: 'One place for food.' }),
  ),
  summary: 'Dining folds into a single Food & drink category.',
})

describe('RedesignWithAi', () => {
  it('is absent when the deployment has no AI', () => {
    withAi(false)
    render(<RedesignWithAi />)
    expect(
      screen.queryByRole('button', { name: /redesign with ai/i }),
    ).toBeNull()
  })

  it('asks, shows the proposal, takes an edit and applies it', async () => {
    withAi(true)
    planning.proposePlan.mockResolvedValue(proposal())
    planning.applyPlan.mockResolvedValue(undefined)
    render(<RedesignWithAi />)

    fireEvent.click(screen.getByRole('button', { name: /redesign with ai/i }))
    fireEvent.change(
      screen.getByLabelText(/what would you like from your categories/i),
      { target: { value: 'Simpler food please' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Suggest categories' }))

    expect(
      await screen.findByText(
        'Dining folds into a single Food & drink category.',
      ),
    ).toBeTruthy()
    expect(planning.proposePlan).toHaveBeenCalledWith('Simpler food please')
    expect(await screen.findByText(/takes in dining/i)).toBeTruthy()

    const name = screen
      .getAllByRole('textbox', { name: 'Name' })
      .find((input) => (input as HTMLInputElement).value === 'Food & drink')
    fireEvent.change(name as HTMLElement, {
      target: { value: 'Eating' },
    })
    expect(screen.getByRole('button', { name: 'Undo my edits' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    const confirm = await screen
      .findByRole('alertdialog')
      .catch(() =>
        screen.getByRole('dialog', { name: 'Apply the new categories?' }),
      )
    fireEvent.click(within(confirm).getByRole('button', { name: 'Apply' }))

    expect(await screen.findByRole('button', { name: 'Done' })).toBeTruthy()
    const applied = planning.applyPlan.mock.calls[0][0] as CategoryPlan
    expect(applied.categories.find((c) => c.key === 'food')?.name).toBe(
      'Eating',
    )
  })

  it('keeps the request and says why when the AI fails', async () => {
    withAi(true)
    planning.proposePlan.mockRejectedValue({ code: 'ai.failed' })
    render(<RedesignWithAi />)

    fireEvent.click(screen.getByRole('button', { name: /redesign with ai/i }))
    fireEvent.change(
      screen.getByLabelText(/what would you like from your categories/i),
      { target: { value: 'Anything' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Suggest categories' }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(
      screen.getByLabelText(/what would you like from your categories/i),
    ).toHaveProperty('value', 'Anything')
  })
})
