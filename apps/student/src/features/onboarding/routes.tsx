import type { RouteHandle } from '@exam-prep/app-core'
import type { RouteObject } from 'react-router'
import { isOnboarded } from './finished'
import { OnboardingPage } from './OnboardingPage'

export const routes: RouteObject[] = [
  {
    path: '/welcome',
    element: <OnboardingPage />,
    handle: { bare: true, first: (user) => !isOnboarded(user.id) } satisfies RouteHandle,
  },
]
