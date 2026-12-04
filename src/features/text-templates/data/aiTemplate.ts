import type {
  AiLearned,
  ExtractionTemplate,
} from '#/features/text-templates/api/types'
import { ApiError } from '#/lib/apiError'

/** How a rule's template is being made: taps on a sample, or the AI reading examples. */
export type ReadMode = 'tap' | 'ai'

const AI_ERRORS: Record<string, string> = {
  'ai.unavailable':
    'AI reading isn’t available right now. Tap the values instead.',
  'ai.rate_limited':
    'You’ve asked the AI a lot in the last hour. Try again later, or tap the values instead.',
  'ai.template_unverified':
    'The AI couldn’t write a pattern that reads every example. Try fewer examples that look alike.',
  'ai.failed': 'The AI couldn’t read these examples this time. Try again.',
  'ai.samples_invalid': 'Pick at least one example, none of them empty.',
}

/** A failed AI request in words the editor shows. */
export function aiErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.fieldError('currency.code'))
      return 'Choose a currency you use, or read it from the message.'
    const known = AI_ERRORS[error.code]
    if (known) return known
    if (error.status === 0)
      return 'Couldn’t reach the server. Check your connection.'
  }
  return 'Something went wrong. Try again.'
}

/** Where a rule starts: the AI when it can and the rule has nothing tapped to keep. */
export const initialReadMode = (
  aiAvailable: boolean,
  template: ExtractionTemplate | null,
): ReadMode =>
  aiAvailable && (template === null || template.kind === 'patterns')
    ? 'ai'
    : 'tap'

/** "Read 3 of 4 examples" — how well the AI's pattern holds across them. */
export const aiScore = (
  learned: AiLearned,
): { read: number; total: number } => ({
  read: learned.readings.filter((r) => r.complete).length,
  total: learned.readings.length,
})
