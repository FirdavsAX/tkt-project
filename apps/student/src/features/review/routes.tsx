import type { RouteHandle } from '@exam-prep/app-core'
import type { RouteObject } from 'react-router'
import { ReviewPage } from './ReviewPage'
import { SessionPage } from './SessionPage'
import './review.css'

const handle = { bare: true } satisfies RouteHandle

export const routes: RouteObject[] = [
  { path: '/practice', element: <ReviewPage /> },
  { path: '/practice/review', element: <SessionPage />, handle },
  { path: '/practice/decks/:deckId', element: <SessionPage />, handle },
]
