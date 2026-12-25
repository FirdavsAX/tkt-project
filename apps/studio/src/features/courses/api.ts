import { useApi } from '@exam-prep/app-core'
import {
  type CourseList,
  courseListSchema,
  type Topic,
  topicListSchema,
} from '@exam-prep/contracts/catalog'
import { useQuery } from '@tanstack/react-query'
import { builderKey, inOrder, useReorder } from '../lessons/api'

export type Course = CourseList['courses'][number]
export type Module = Course['modules'][number]

const coursesKey = [...builderKey, 'courses']
const topicsKey = (moduleId: string) => [...builderKey, 'topics', moduleId]

export function useCourses() {
  const api = useApi()
  return useQuery({
    queryKey: coursesKey,
    queryFn: () => api(courseListSchema, '/v1/catalog/courses'),
  })
}

export function useTopics(moduleId: string) {
  const api = useApi()
  return useQuery({
    queryKey: topicsKey(moduleId),
    queryFn: () => api(topicListSchema, `/v1/catalog/studio/modules/${moduleId}/topics`),
  })
}

export const useModuleOrder = (courseId: string) =>
  useReorder<CourseList>(
    coursesKey,
    `/v1/catalog/studio/courses/${courseId}/module-order`,
    ({ courses }, ids) => ({
      courses: courses.map((course) =>
        course.id === courseId ? { ...course, modules: inOrder(course.modules, ids) } : course,
      ),
    }),
  )

export const useTopicOrder = (moduleId: string) =>
  useReorder<{ topics: Topic[] }>(
    topicsKey(moduleId),
    `/v1/catalog/studio/modules/${moduleId}/topic-order`,
    ({ topics }, ids) => ({ topics: inOrder(topics, ids) }),
  )
