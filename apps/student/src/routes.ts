import type { RouteObject } from 'react-router'

/** Every `features/<name>/routes.tsx` exports `routes`. Adding a feature needs no change here. */
const features = import.meta.glob<RouteObject[]>('./features/*/routes.tsx', {
  eager: true,
  import: 'routes',
})

export const routes: RouteObject[] = Object.values(features).flat()
