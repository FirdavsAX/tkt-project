import type { AttemptStatus } from '@exam-prep/contracts/assessment-attempts'
import type { QuestionOption } from '@exam-prep/ui/components'

type Asked = { id: string; setId: string | null; type: 'multiple_choice' | 'matching' }

/** What is on the screen at once: one question, or a whole matching set. */
export type Step<Question> = { key: string; start: number; questions: [Question, ...Question[]] }

export function stepsOf<Question extends Asked>(questions: readonly Question[]) {
  const steps: Step<Question>[] = []
  questions.forEach((question, index) => {
    const last = steps.at(-1)
    if (last && question.setId !== null && last.questions[0].setId === question.setId) {
      last.questions.push(question)
    } else {
      steps.push({ key: question.id, start: index + 1, questions: [question] })
    }
  })
  return steps
}

/** "7", or "7–11" for a set. */
export function stepNumbers({ start, questions }: Step<unknown>) {
  return questions.length === 1 ? `${start}` : `${start}–${start + questions.length - 1}`
}

export const toOptions = (options: { key: string; text: string }[]): QuestionOption[] =>
  options.map(({ key, text }) => ({ id: key, text }))

/** Methodists write questions in the language of the exam. */
export const contentLang = 'en'

export const attemptPath = ({ id, status }: { id: string; status: AttemptStatus }) =>
  `/practice/${status === 'in_progress' ? 'attempts' : 'results'}/${id}`
