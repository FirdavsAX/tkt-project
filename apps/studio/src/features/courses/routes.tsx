import type { RouteObject } from 'react-router'
import { CoursesPage } from './CoursesPage'
import { ModulePage } from './ModulePage'

export const routes: RouteObject[] = [
  { path: '/courses', element: <CoursesPage /> },
  { path: '/courses/modules/:id', element: <ModulePage /> },
]
