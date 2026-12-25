import type { RouteObject } from 'react-router'
import { ProductsPage } from './ProductsPage'
import { PromoCodesPage } from './PromoCodesPage'
import { RequestsPage } from './RequestsPage'
import { SalesLayout } from './SalesLayout'
import { SettingsPage } from './SettingsPage'
import './sales.css'

export const routes: RouteObject[] = [
  {
    path: '/sales',
    element: <SalesLayout />,
    children: [
      { index: true, element: <RequestsPage /> },
      { path: 'products', element: <ProductsPage /> },
      { path: 'promo-codes', element: <PromoCodesPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
]
