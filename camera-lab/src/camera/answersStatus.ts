import type { TestStatus } from '../shared/types'

/** Pass only if every question has the answer Yes. One No is a failure. */
export function answersStatus(answers: Record<string, string>, questions: readonly string[]): TestStatus {
  if (questions.some((q) => answers[q] === 'No')) return 'fail'
  return questions.every((q) => answers[q] === 'Yes') ? 'pass' : 'not-tested'
}
