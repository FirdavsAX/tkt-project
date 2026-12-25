import type { RouteObject } from 'react-router'
import { AnalyticsLayout } from './AnalyticsLayout'
import { OverviewPage } from './OverviewPage'
import { QuestionResultsPage } from './QuestionResultsPage'

export const routes: RouteObject[] = [
  {
    path: '/analytics',
    element: <AnalyticsLayout />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: 'questions', element: <QuestionResultsPage /> },
    ],
  },
]
