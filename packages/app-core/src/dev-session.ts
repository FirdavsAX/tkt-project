import type { Role, SessionSource } from './session'

const storageKey = 'fake-user-roles'
const roles: readonly Role[] = ['student', 'methodist', 'admin']

/**
 * A made-up user for working on screens before sign-in exists. Never part of a production build.
 * `?roles=methodist,admin` changes the roles until the tab closes, and `?roles=` signs out.
 */
export function createFakeSession(defaultRoles: readonly Role[]): SessionSource {
  const asked = new URLSearchParams(window.location.search).get('roles')
  if (asked !== null) sessionStorage.setItem(storageKey, asked)
  const chosen = sessionStorage.getItem(storageKey)
  const userRoles =
    chosen === null ? defaultRoles : roles.filter((role) => chosen.split(',').includes(role))

  return {
    load: async () =>
      userRoles.length > 0 ? { id: 'fake-user', name: 'Fake User', roles: userRoles } : null,
    accessToken: () => null,
    refresh: async () => false,
  }
}
