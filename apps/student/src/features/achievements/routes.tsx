import type { RouteObject } from 'react-router'
import { AchievementsPage } from './AchievementsPage'

export const routes: RouteObject[] = [
  { path: '/profile/achievements', element: <AchievementsPage /> },
]
