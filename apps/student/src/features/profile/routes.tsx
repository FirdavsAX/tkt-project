import type { RouteObject } from 'react-router'
import { sessionSource } from '../auth/session'
import { ProfilePage } from './ProfilePage'

export const routes: RouteObject[] = [
  { path: '/profile', element: <ProfilePage session={sessionSource} /> },
]
