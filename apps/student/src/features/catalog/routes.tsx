import type { RouteObject } from 'react-router'
import { CatalogPage } from './CatalogPage'
import './catalog.css'
import { ModulePage } from './ModulePage'

export const routes: RouteObject[] = [
  { path: '/learn', element: <CatalogPage /> },
  { path: '/learn/modules/:moduleId', element: <ModulePage /> },
]
