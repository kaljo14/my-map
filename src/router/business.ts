import type { RouteRecordRaw, Router } from 'vue-router'
import { businessSelector, isBusinessPath, legacyBusinessPath } from '@/businessSelector'

const monitor = () => import('@/views/MonitorView.vue')
const meta = { requiresAuth: true }

export const businessRoutes: RouteRecordRaw[] = [
  { path: '/business', name: 'business', component: () => import('@/views/MapView.vue'), meta },
  { path: '/business/listings', name: 'business-listings', component: monitor, meta },
  { path: '/business/activity', name: 'business-activity', component: monitor, meta },
  { path: '/business/sites', name: 'business-sites', component: monitor, meta },
  { path: '/business/shops', alias: '/retail/shops', name: 'shop-finder', component: monitor, meta },
]

export function registerWorkspaceRoutes(router: Router) {
  router.beforeEach(to => {
    const path = legacyBusinessPath(to.path, to.query.retailPreview)
    if (path || (to.query.retailPreview !== undefined && (isBusinessPath(to.path) || to.path === '/map' || to.name === 'monitor'))) {
      const query = { ...to.query }
      delete query.retailPreview
      return { path: path ?? to.path, query, hash: to.hash, replace: true }
    }
    if (to.meta.requiresAuth || to.name === 'map' || to.name === 'monitor') {
      if (isBusinessPath(to.path) !== businessSelector) {
        window.location.assign(router.resolve(to).href)
        return false
      }
    }
  })
}
