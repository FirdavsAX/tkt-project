import type { RouteObject } from 'react-router'
import { AuditPage } from './AuditPage'
import { UserPage } from './UserPage'
import { UsersPage } from './UsersPage'

export const routes: RouteObject[] = [
  { path: '/admin', element: <UsersPage /> },
  { path: '/admin/users/:userId', element: <UserPage /> },
  { path: '/admin/audit', element: <AuditPage /> },
]
