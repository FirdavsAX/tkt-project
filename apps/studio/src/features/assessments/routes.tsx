import type { RouteObject } from 'react-router'
import { EditorPage } from './EditorPage'
import { ListPage } from './ListPage'

export const routes: RouteObject[] = [
  { path: '/assessments', element: <ListPage /> },
  { path: '/assessments/:assessmentId', element: <EditorPage /> },
]
