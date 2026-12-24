import { ErrorState, LoadingState } from '@exam-prep/ui/components'
import { languages } from '@exam-prep/ui/i18n'
import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { matchPath, Navigate, Outlet, type RouteObject, useLocation } from 'react-router'
import { type Role, type User, useSession } from './session'
import { ComingSoon, NotFound, RouteCrash, SignedOut } from './states'

/** What a top-level route of a feature can say about itself in `handle`. */
export type RouteHandle = {
  /** Opens without signing in and without the menu. */
  public?: boolean
  /** Hides the menu, for example during a mock exam. */
  bare?: boolean
  /** Opens before any other screen while this is true, for example onboarding. */
  first?: (user: User) => boolean
}

/** A menu entry. A feature that registers a route at `path` takes the place of the fallback. */
export type Section = {
  path: `/${string}`
  /** Key in the app's `shell` language file, under `sections`. */
  label: string
  /** Who sees it. Everyone when left out. The server still checks every request. */
  roles?: readonly Role[]
  fallback?: ReactNode
}

export function sectionAt<S extends Section>(sections: readonly S[], pathname: string) {
  return sections.find(({ path }) => matchPath({ path, end: path === '/' }, pathname))
}

/** A feature that registers this path as `public` becomes the sign-in screen. */
const signInPath = '/login'

export function buildRoutes(
  features: RouteObject[],
  shell: ReactNode,
  sections: readonly Section[],
): RouteObject[] {
  const handleOf = (route: RouteObject): RouteHandle => route.handle ?? {}
  const publicRoutes = features.filter((route) => handleOf(route).public)
  const signedIn = features.filter((route) => !handleOf(route).public)
  const firstRoutes = signedIn.flatMap(({ path, handle }) => {
    const { first }: RouteHandle = handle ?? {}
    return path && first ? { path, first } : []
  })
  const canSignIn = publicRoutes.some((route) => route.path === signInPath)

  return [
    { errorElement: <RouteCrash />, children: publicRoutes },
    {
      element: <RequireSession canSignIn={canSignIn} firstRoutes={firstRoutes} />,
      errorElement: <RouteCrash />,
      children: [
        ...signedIn.filter((route) => handleOf(route).bare),
        {
          element: shell,
          children: [
            {
              // Inside the shell, so the menu still works when a screen breaks.
              errorElement: <RouteCrash />,
              children: [
                ...signedIn.filter((route) => !handleOf(route).bare),
                // On equal paths the router takes the first, so these show only without a feature.
                ...sections.map(({ path, fallback }) => ({
                  path,
                  element: fallback ?? <ComingSoon />,
                })),
                { path: '*', element: <NotFound /> },
              ],
            },
          ],
        },
      ],
    },
  ]
}

type FirstRoute = { path: string; first: (user: User) => boolean }

function RequireSession({
  canSignIn,
  firstRoutes,
}: {
  canSignIn: boolean
  firstRoutes: readonly FirstRoute[]
}) {
  const { i18n } = useTranslation()
  const location = useLocation()
  const { data: user, isPending, isError, isFetching, refetch } = useSession()

  const language = user?.language
  useEffect(() => {
    if (language && languages.includes(language)) void i18n.changeLanguage(language)
  }, [i18n, language])

  if (user) {
    const next = firstRoutes.find(({ first }) => first(user))
    if (!next || next.path === location.pathname) return <Outlet />
    return <Navigate to={next.path} replace state={{ from: location }} />
  }
  if (isPending) return <LoadingState />
  if (isError) return <ErrorState onRetry={() => void refetch()} retrying={isFetching} />
  if (canSignIn) return <Navigate to={signInPath} replace state={{ from: location }} />
  return <SignedOut />
}
