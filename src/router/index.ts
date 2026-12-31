import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { shallowRef, watch } from 'vue'
import { isStandaloneApp } from '../pwa'
import auth from '../services/auth'
import { businessRoutes, registerWorkspaceRoutes } from './business'
import { monitorRoutes } from './monitor'

const LandingView = () => import('../views/LandingView.vue')
const MapView = () => import('../views/MapView.vue')
const SignInView = () => import('../views/SignInView.vue')
const FeaturesView = () => import('../views/FeaturesView.vue')

function waitForClerk(): Promise<void> {
  if (auth.isLoaded.value) return Promise.resolve()
  return new Promise(resolve => {
    const stop = watch(auth.isLoaded, loaded => {
      if (loaded) { stop(); resolve() }
    })
  })
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/monitor/houses', redirect: '/monitor?market=sale&houses=all' },
    ...businessRoutes,
    {
      path: '/',
      name: 'home',
      component: LandingView
    },
    {
      path: '/features',
      name: 'features',
      component: FeaturesView
    },
    {
      path: '/sign-in/:pathMatch(.*)*',
      name: 'sign-in',
      component: SignInView
    },
    ...monitorRoutes,
    {
      path: '/map',
      name: 'map',
      component: MapView,
      meta: { requiresAuth: true }
    }
  ]
})

registerWorkspaceRoutes(router)

export const pendingRoute = shallowRef<RouteLocationNormalized>()
export const initialRouteFailed = shallowRef(false)

function clearPendingRoute(to: RouteLocationNormalized) {
  if (pendingRoute.value === to) pendingRoute.value = undefined
}

router.beforeEach(async (to) => {
  // Home Screen shortcuts can reopen the saved URL instead of the manifest start URL.
  if (to.name === 'home' && isStandaloneApp()) return { path: '/monitor', replace: true }

  pendingRoute.value = to
  if (!to.meta.requiresAuth) return

  await waitForClerk()

  if (!auth.isAuthenticated.value) {
    // Redirecting back to the current sign-in page won't start another navigation.
    clearPendingRoute(to)
    return { name: 'sign-in', query: { returnTo: to.fullPath } }
  }
})

router.afterEach(clearPendingRoute)

router.onError((_error, to) => {
  clearPendingRoute(to)
  if (!router.currentRoute.value.matched.length) initialRouteFailed.value = true
})

export default router
