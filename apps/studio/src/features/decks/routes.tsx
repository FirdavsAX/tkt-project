import type { RouteObject } from 'react-router'
import { DeckPage } from './DeckPage'
import { DecksPage } from './DecksPage'
import '../lessons/builder.css'

export const routes: RouteObject[] = [
  { path: '/decks', element: <DecksPage /> },
  { path: '/decks/:id', element: <DeckPage /> },
]
