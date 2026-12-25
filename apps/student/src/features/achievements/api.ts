import { useApi } from '@exam-prep/app-core'
import { achievementsSchema } from '@exam-prep/contracts/learning-achievements'
import { useQuery } from '@tanstack/react-query'

export function useAchievements() {
  const api = useApi()
  return useQuery({
    queryKey: ['achievements'],
    queryFn: ({ signal }) => api(achievementsSchema, '/v1/learning/achievements', { signal }),
  })
}
