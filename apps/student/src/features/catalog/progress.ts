import { useApi } from '@exam-prep/app-core'
import { nextStepsSchema, progressSchema } from '@exam-prep/contracts/learning-progress'
import { useQuery } from '@tanstack/react-query'

export const progressKey = ['progress'] as const

/** Completion and mastery by module. The screens also work without it. */
export function useProgress() {
  const api = useApi()
  return useQuery({
    queryKey: progressKey,
    queryFn: () => api(progressSchema, '/v1/learning/progress'),
  })
}

export function useNextSteps() {
  const api = useApi()
  return useQuery({
    queryKey: ['next-steps'],
    queryFn: () => api(nextStepsSchema, '/v1/learning/next-steps'),
    // Almost every visit to another screen changes the answer, and an old one would flash first.
    gcTime: 0,
  })
}
