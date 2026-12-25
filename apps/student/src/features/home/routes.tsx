import type { RouteObject } from 'react-router'
import '../catalog/catalog.css'
import { HomePage } from './HomePage'
import './home.css'

export const routes: RouteObject[] = [{ path: '/', element: <HomePage /> }]
