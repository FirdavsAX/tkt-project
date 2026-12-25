import type { Role, Section } from '@exam-prep/app-core'

/** Who may open Studio at all. */
export const staffRoles: readonly Role[] = ['methodist', 'admin']

type StudioSection = Section & { roles: readonly Role[]; group?: 'content' | 'admin' }

export const sections: readonly StudioSection[] = [
  { path: '/', label: 'home', roles: staffRoles },
  { path: '/courses', label: 'courses', roles: ['methodist'], group: 'content' },
  { path: '/questions', label: 'questions', roles: ['methodist'], group: 'content' },
  { path: '/lessons', label: 'lessons', roles: ['methodist'], group: 'content' },
  { path: '/decks', label: 'decks', roles: ['methodist'], group: 'content' },
  { path: '/assessments', label: 'assessments', roles: ['methodist'], group: 'content' },
  { path: '/issues', label: 'issues', roles: staffRoles },
  { path: '/analytics', label: 'analytics', roles: staffRoles },
  { path: '/sales', label: 'sales', roles: ['admin'], group: 'admin' },
  { path: '/admin', label: 'admin', roles: ['admin'], group: 'admin' },
]

export const allowed = (allowedRoles: readonly Role[], userRoles: readonly Role[]) =>
  allowedRoles.some((role) => userRoles.includes(role))
