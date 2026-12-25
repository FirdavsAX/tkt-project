import { useApi } from '@exam-prep/app-core'
import { studioDeckSchema } from '@exam-prep/contracts/learning-flashcards'
import { useQuery } from '@tanstack/react-query'
import { builderKey } from '../lessons/api'

export const deckKey = (id: string) => [...builderKey, 'deck', id]

export function useDeck(id: string) {
  const api = useApi()
  return useQuery({
    queryKey: deckKey(id),
    queryFn: () => api(studioDeckSchema, `/v1/learning/studio/decks/${id}`),
  })
}
