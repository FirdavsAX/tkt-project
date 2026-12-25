import { ApiError, useApi } from '@exam-prep/app-core'
import { courseListSchema } from '@exam-prep/contracts/catalog'
import {
  type CardRating,
  cardScheduleSchema,
  type DeckList,
  deckListSchema,
  deckSchema,
  dueCardsSchema,
  type StudentCard,
} from '@exam-prep/contracts/learning-flashcards'
import { mistakeListSchema } from '@exam-prep/contracts/learning-progress'
import {
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useRef } from 'react'

const overviewKey = ['review'] as const

/** Few enough to finish in one sitting. The next ones are offered at the end. */
const sessionSize = 20

/** The earliest of the dates, or null when there are none. */
export const earliest = (dates: (string | null | undefined)[]): string | null =>
  dates.reduce<string | null>(
    (first, date) => (date && (!first || Date.parse(date) < Date.parse(first)) ? date : first),
    null,
  )

const mistakesPageSize = 20

const nextDueAt = (cards: StudentCard[]) => earliest(cards.map(({ schedule }) => schedule?.dueAt))

/** Every module with its decks. `data` is there only when all of it has loaded. */
export function useOverview() {
  const api = useApi()
  const [courses, due, mistakes] = useQueries({
    queries: [
      {
        queryKey: [...overviewKey, 'courses'],
        queryFn: () => api(courseListSchema, '/v1/catalog/courses'),
      },
      {
        queryKey: [...overviewKey, 'due'],
        queryFn: () => api(dueCardsSchema, '/v1/learning/cards/due?limit=1'),
      },
      {
        queryKey: [...overviewKey, 'mistake-count'],
        queryFn: () => api(mistakeListSchema, '/v1/learning/mistakes?limit=1'),
      },
    ],
  })
  const modules = courses.data?.courses.flatMap((course) => course.modules)
  const open = modules?.filter(({ hasAccess }) => hasAccess) ?? []
  const lists = useQueries({
    queries: open.map(({ id }) => ({
      queryKey: [...overviewKey, 'decks', id],
      queryFn: () => api(deckListSchema, `/v1/learning/decks?moduleId=${id}`),
    })),
  })
  const queries = [courses, due, mistakes, ...lists]
  const decksOf = new Map(open.map(({ id }, index) => [id, lists[index]?.data?.decks]))
  const isLoaded = lists.every(({ data }) => data !== undefined)
  return {
    data:
      modules && due.data && mistakes.data && isLoaded
        ? {
            dueCount: due.data.total,
            mistakeCount: mistakes.data.total,
            modules: modules.map(({ id, title, hasAccess }) => ({
              id,
              title,
              hasAccess,
              // A deck without cards has nothing to open.
              decks: (decksOf.get(id) ?? []).filter(({ cardCount }) => cardCount > 0),
            })),
          }
        : undefined,
    isError: queries.some(({ isError }) => isError),
    isFetching: queries.some(({ isFetching }) => isFetching),
    refetch: () => void Promise.all(queries.map(({ refetch }) => refetch())),
  }
}

export type Overview = NonNullable<ReturnType<typeof useOverview>['data']>
export type DeckSummary = DeckList['decks'][number]

/** When the next card of these decks comes back. Null while it loads or when nothing is planned. */
export function useNextDue(decks: DeckSummary[]): string | null {
  const api = useApi()
  const started = decks.filter(({ cardCount, newCount }) => cardCount > newCount)
  const queries = useQueries({
    queries: started.map(({ id }) => ({
      queryKey: [...overviewKey, 'deck', id],
      queryFn: () => api(deckSchema, `/v1/learning/decks/${id}`),
    })),
  })
  // A part of the answer could name a date that is too late.
  if (!queries.every(({ data }) => data)) return null
  return earliest(queries.map(({ data }) => data && nextDueAt(data.cards)))
}

/** The latest mistakes first. `data` is one flat list. */
export function useMistakes() {
  const api = useApi()
  return useInfiniteQuery({
    queryKey: ['review-mistakes'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api(mistakeListSchema, `/v1/learning/mistakes?limit=${mistakesPageSize}&offset=${pageParam}`),
    getNextPageParam: ({ total, mistakes }, _pages, offset) => {
      const next = offset + mistakes.length
      return mistakes.length > 0 && next < total ? next : undefined
    },
    select: ({ pages }) => pages.flatMap(({ mistakes }) => mistakes),
  })
}

export type Session = {
  title: string | null
  cards: StudentCard[]
  /** Cards that wait beyond this session. */
  left: number
  /** Known only when a deck has nothing to repeat now. */
  nextDueAt: string | null
}

/**
 * The cards for one sitting: of one deck, or due ones from everywhere without `deckId`.
 * The server says which cards are due, because this device's clock may be wrong.
 */
export function useCardSession({
  deckId,
  ahead,
  round,
}: {
  deckId: string | undefined
  /** Takes every card of the deck, also those whose time has not come. */
  ahead: boolean
  round: number
}) {
  const api = useApi()
  return useQuery({
    queryKey: ['review-session', deckId ?? null, ahead, round],
    // The cards must not change while the student goes through them, and are old news afterwards.
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    queryFn: async (): Promise<Session> => {
      const duePath = `/v1/learning/cards/due?limit=${sessionSize}` as const
      if (!deckId) {
        const { total, cards } = await api(dueCardsSchema, duePath)
        return { title: null, cards, left: total - cards.length, nextDueAt: null }
      }
      const [deck, due] = await Promise.all([
        api(deckSchema, `/v1/learning/decks/${deckId}`),
        api(dueCardsSchema, `${duePath}&deckId=${deckId}`),
      ])
      if (ahead) return { title: deck.title, cards: deck.cards, left: 0, nextDueAt: null }
      const fresh = deck.cards.filter(({ schedule }) => schedule === null)
      const cards = [...due.cards, ...fresh].slice(0, sessionSize)
      return {
        title: deck.title,
        cards,
        left: due.total + fresh.length - cards.length,
        nextDueAt: cards.length === 0 ? nextDueAt(deck.cards) : null,
      }
    },
  })
}

export const hasCode = (error: Error | null, code: string) =>
  error instanceof ApiError && error.code === code

export function useSaveReview() {
  const api = useApi()
  const queryClient = useQueryClient()
  // A retry of the same rating keeps its key, so the server cannot count it twice.
  const attempt = useRef({ review: '', key: '' })
  return useMutation({
    mutationFn: ({ cardId, rating }: { cardId: string; rating: CardRating }) => {
      const review = `${cardId} ${rating}`
      if (attempt.current.review !== review) {
        attempt.current = { review, key: crypto.randomUUID() }
      }
      return api(cardScheduleSchema, `/v1/learning/cards/${cardId}/reviews`, {
        method: 'POST',
        headers: { 'Idempotency-Key': attempt.current.key },
        body: { rating },
      })
    },
    onSuccess: () => {
      attempt.current = { review: '', key: '' }
      void queryClient.invalidateQueries({ queryKey: overviewKey })
    },
  })
}
