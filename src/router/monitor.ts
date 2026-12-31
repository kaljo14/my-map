import type { RouteRecordRaw } from 'vue-router'

export const monitorRoutes: RouteRecordRaw[] = [
  {
    path: '/property-history',
    name: 'shop-history',
    component: () => import('../views/PropertyHistoryView.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/monitor/map',
    redirect: ({ query, hash }) => ({
      path: '/monitor/inventory',
      // Old map links always referred to Sofia city, even with a stray houses parameter.
      query: { ...query, houses: undefined, mode: query.mode === 'list' ? undefined : 'split' },
      hash,
    }),
  },
  {
    path: '/monitor/:section(activity|inventory|watchlist|analytics)?',
    name: 'monitor',
    component: () => import('../views/MonitorView.vue'),
    meta: { requiresAuth: true },
  },
]
