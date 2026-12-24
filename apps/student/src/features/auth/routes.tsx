import type { RouteHandle } from '@exam-prep/app-core'
import type { RouteObject } from 'react-router'
import { SignInPage } from './SignInPage'
import { sessionSource } from './session'

export const routes: RouteObject[] = [
  {
    path: '/login',
    element: <SignInPage session={sessionSource} />,
    handle: { public: true } satisfies RouteHandle,
  },
]
