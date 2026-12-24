import type { RouteObject } from 'react-router'
import { ImportPage } from './ImportPage'

export const routes: RouteObject[] = [{ path: '/questions/import', element: <ImportPage /> }]
