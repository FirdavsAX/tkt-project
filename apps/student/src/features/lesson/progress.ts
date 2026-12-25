import { ApiError, noContent, useApi } from '@exam-prep/app-core'
import { lessonProgressSchema } from '@exam-prep/contracts/learning-progress'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { progressKey } from '../catalog/progress'

const openedKey = (lessonId: string) => ['opened-lesson', lessonId]

/** Tells the server that the lesson is on the screen, once a visit, and gets the progress in it. */
export function useOpenLesson(lessonId: string) {
  const api = useApi()
  return useQuery({
    queryKey: openedKey(lessonId),
    queryFn: () =>
      api(lessonProgressSchema, `/v1/learning/lessons/${lessonId}/open`, { method: 'POST' }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    // The video waits for the answer, and plays without it too, so there is no long retrying.
    retry: 1,
    retryDelay: 500,
  })
}

/** A lost position is not worth a message: the next one follows in seconds. */
export function useSavePosition(lessonId: string, videoKey: string | undefined) {
  const api = useApi()
  const queryClient = useQueryClient()
  return useCallback(
    (seconds: number) => {
      // Without the answer the video started from its beginning, and the saved place may be further.
      if (!queryClient.getQueryData(openedKey(lessonId))) return
      api(noContent, `/v1/learning/lessons/${lessonId}/video-position`, {
        method: 'PUT',
        body: { videoKey, seconds },
      }).catch((error: unknown) => {
        if (error instanceof ApiError && error.code === 'video_changed') {
          void queryClient.invalidateQueries({ queryKey: ['catalog', 'lesson', lessonId] })
        }
      })
    },
    [api, queryClient, lessonId, videoKey],
  )
}

export function useCompleteLesson(lessonId: string) {
  const api = useApi()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api(lessonProgressSchema, `/v1/learning/lessons/${lessonId}/complete`, { method: 'POST' }),
    onSuccess: (progress) => {
      // After the student has left, a new entry would stop the next visit from being sent.
      if (queryClient.getQueryState(openedKey(lessonId))) {
        queryClient.setQueryData(openedKey(lessonId), progress)
      }
      void queryClient.invalidateQueries({ queryKey: progressKey })
    },
  })
}
