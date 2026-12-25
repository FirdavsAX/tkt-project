import type { RouteObject } from 'react-router'
import { ProductPage } from './ProductPage'
import { PurchasePage } from './PurchasePage'
import './purchase.css'

export const routes: RouteObject[] = [
  { path: '/purchase', element: <PurchasePage /> },
  { path: '/purchase/:productId', element: <ProductPage /> },
]
