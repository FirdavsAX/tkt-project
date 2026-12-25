import type { RouteObject } from 'react-router'
import '../catalog/catalog.css'
import { LessonPage } from './LessonPage'
import './lesson.css'

export const routes: RouteObject[] = [{ path: '/learn/lessons/:lessonId', element: <LessonPage /> }]
