import type { RouteObject } from 'react-router'
import { LessonPage } from './LessonPage'
import { LessonPreviewPage } from './LessonPreviewPage'
import { LessonsPage } from './LessonsPage'
import './builder.css'

export const routes: RouteObject[] = [
  { path: '/lessons', element: <LessonsPage /> },
  { path: '/lessons/:id', element: <LessonPage /> },
  { path: '/lessons/:id/preview', element: <LessonPreviewPage /> },
]
