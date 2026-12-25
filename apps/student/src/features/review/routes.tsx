import type { RouteHandle } from '@exam-prep/app-core'
import type { RouteObject } from 'react-router'
import { MistakesPage } from './MistakesPage'
import { ReviewPage } from './ReviewPage'
import { SessionPage } from './SessionPage'
import './review.css'

const handle = { bare: true } satisfies RouteHandle

export const routes: RouteObject[] = [
  { path: '/practice/mistakes', element: <MistakesPage /> },
  { path: '/practice/cards', element: <ReviewPage /> },
  { path: '/practice/review', element: <SessionPage />, handle },
  { path: '/practice/decks/:deckId', element: <SessionPage />, handle },
]
