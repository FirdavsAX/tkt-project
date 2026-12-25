import type { RouteHandle } from '@exam-prep/app-core'
import type { RouteObject } from 'react-router'
import { AttemptPage } from './AttemptPage'
import { HistoryPage } from './HistoryPage'
import { PracticePage } from './PracticePage'
import { ResultPage } from './ResultPage'
import { TestPage } from './TestPage'
import '../catalog/catalog.css'
import './tests.css'

export const routes: RouteObject[] = [
  { path: '/practice', element: <PracticePage /> },
  { path: '/practice/history', element: <HistoryPage /> },
  { path: '/practice/tests/:assessmentId', element: <TestPage /> },
  {
    path: '/practice/attempts/:attemptId',
    element: <AttemptPage />,
    handle: { bare: true } satisfies RouteHandle,
  },
  { path: '/practice/results/:attemptId', element: <ResultPage /> },
]
