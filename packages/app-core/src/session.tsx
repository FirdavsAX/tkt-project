import type { Language } from '@exam-prep/ui/i18n'
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import type { ApiRequest } from './api'
import type { ThemeStore } from './theme'

export type Role = 'student' | 'methodist' | 'admin'

export type User = {
  id: string
  name: string
  roles: readonly Role[]
  /** The language saved in the account. It wins over the one remembered on this device. */
  language?: Language
}

/**
 * How the app signs in. `features/auth/session.ts` exports one as `sessionSource`.
 * Tabs of one browser share a refresh token, so `refresh` must not run in two tabs at once.
 */
export type SessionSource = {
  /** Returns null when nobody is signed in. Rejects only when that could not be found out. */
  load(): Promise<User | null>
  accessToken(): string | null
  /** Returns false when the session is over and rejects when the server could not be reached. */
  refresh(): Promise<boolean>
  saveLanguage?(language: Language): Promise<void>
}

export type AppServices = { api: ApiRequest; source: SessionSource; theme: ThemeStore }

export const AppContext = createContext<AppServices | null>(null)

export function useServices(): AppServices {
  const services = useContext(AppContext)
  if (!services) throw new Error('This hook works only inside an app started with startApp')
  return services
}

export const useApi = (): ApiRequest => useServices().api

export const sessionKey = ['session'] as const

/** After signing in or out, call `refetch` so the app notices. */
export function useSession() {
  const { source } = useServices()
  return useQuery({
    queryKey: sessionKey,
    queryFn: () => source.load(),
    staleTime: Number.POSITIVE_INFINITY,
    // Someone who comes back to the page learns at once that another device took over.
    refetchOnWindowFocus: 'always',
  })
}

/** Call after signing in. Forgets what an earlier user left behind and loads the new one. */
export function useStartSession() {
  const queryClient = useQueryClient()
  const { refetch } = useSession()
  return () => {
    endSession(queryClient)
    return refetch()
  }
}

/** The signed-in user. Every screen has one, except routes marked `public`. */
export function useUser(): User {
  const { data } = useSession()
  if (!data) throw new Error('useUser needs a signed-in user')
  return data
}

/** Forgets the user and everything loaded for them. */
export function endSession(queryClient: QueryClient) {
  queryClient.setQueryData(sessionKey, null)
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== sessionKey[0] })
}
