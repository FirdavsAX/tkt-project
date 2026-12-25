import { ApiError } from '@exam-prep/app-core'
import type { SaveAnswers } from '@exam-prep/contracts/assessment-attempts'

type Answers = Readonly<Record<string, string>>
type Question = { id: string; options: { key: string }[]; selectedOptionKey: string | null }

const storageKey = (attemptId: string) => `unsent-answers:${attemptId}`

/** Answers this device holds and the server has not confirmed. */
export function readUnsent(attemptId: string, questions: readonly Question[]): Answers {
  let stored: unknown
  try {
    stored = JSON.parse(localStorage.getItem(storageKey(attemptId)) ?? '{}')
  } catch {
    return {}
  }
  const keys = new Map(Object.entries(stored ?? {}))
  return Object.fromEntries(
    questions.flatMap(({ id, options, selectedOptionKey }) => {
      const key = keys.get(id)
      const isNew = key !== selectedOptionKey && options.some((option) => option.key === key)
      return isNew ? [[id, String(key)]] : []
    }),
  )
}

export function writeUnsent(attemptId: string, answers: Answers) {
  try {
    if (Object.keys(answers).length === 0) localStorage.removeItem(storageKey(attemptId))
    else localStorage.setItem(storageKey(attemptId), JSON.stringify(answers))
  } catch {
    // Without storage the answers still wait in memory until the page closes.
  }
}

export type SyncState = {
  /** Every answer given on this screen, sent or not. It wins over what the server returned. */
  chosen: Answers
  unsent: number
  /** The last try failed. Another follows on its own. */
  failing: boolean
  /** The server takes no more answers. */
  closed: boolean
}

type Options = {
  attemptId: string
  questions: readonly Question[]
  save: (answers: SaveAnswers['answers']) => Promise<unknown>
}

const firstRetryMs = 2000
const lastRetryMs = 10_000

/** Sends each answer at once, one request at a time, and keeps on the device what did not arrive. */
export function createAnswerSync({ attemptId, questions, save }: Options) {
  let unsent = readUnsent(attemptId, questions)
  let state: SyncState = {
    chosen: unsent,
    unsent: Object.keys(unsent).length,
    failing: false,
    closed: false,
  }
  let running: Promise<boolean> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let active = false
  const listeners = new Set<() => void>()

  function update(changes: Partial<SyncState>) {
    state = { ...state, ...changes, unsent: Object.keys(unsent).length }
    for (const listener of listeners) listener()
  }

  async function sendAll() {
    clearTimeout(timer)
    while (Object.keys(unsent).length > 0) {
      const batch = unsent
      try {
        await save(
          Object.entries(batch).map(([attemptQuestionId, optionKey]) => ({
            attemptQuestionId,
            optionKey,
          })),
        )
      } catch (error) {
        if (error instanceof ApiError && error.code === 'attempt_closed') {
          update({ failing: false, closed: true })
          return false
        }
        update({ failing: true })
        if (active) timer = setTimeout(flush, Math.min(firstRetryMs * 2 ** failures, lastRetryMs))
        failures += 1
        return false
      }
      failures = 0
      // An answer changed meanwhile still has to go.
      unsent = Object.fromEntries(Object.entries(unsent).filter(([id, key]) => batch[id] !== key))
      writeUnsent(attemptId, unsent)
      update({ failing: false })
    }
    return true
  }

  /** Resolves to whether the server has every answer. */
  function flush(): Promise<boolean> {
    if (state.closed) return Promise.resolve(false)
    if (!running && Object.keys(unsent).length === 0) return Promise.resolve(true)
    running ??= sendAll().finally(() => {
      running = null
    })
    return running
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    choose(questionId: string, optionKey: string) {
      unsent = { ...unsent, [questionId]: optionKey }
      writeUnsent(attemptId, unsent)
      update({ chosen: { ...state.chosen, [questionId]: optionKey } })
      // While requests fail, the timer decides when to try again.
      if (!state.failing) void flush()
    },
    flush,
    start() {
      const retry = () => void flush()
      active = true
      window.addEventListener('online', retry)
      retry()
      return () => {
        active = false
        clearTimeout(timer)
        window.removeEventListener('online', retry)
      }
    },
  }
}
