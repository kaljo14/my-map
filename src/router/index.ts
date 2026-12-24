import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { shallowRef, watch } from 'vue'
import LandingView from '../views/LandingView.vue'
import auth from '../services/auth'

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
    {
      path: '/retail/shops',
      name: 'shop-finder',
      component: () => import('../views/MonitorView.vue'),
      meta: { requiresAuth: true },
    },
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
    {
      path: '/monitor/:section(activity|inventory|map|watchlist|analytics)?',
      name: 'monitor',
      component: () => import('../views/MonitorView.vue'),
      meta: { requiresAuth: true }
    },
    {
      path: '/map',
      name: 'map',
      component: MapView,
      meta: { requiresAuth: true }
    }
  ]
})

export const pendingRoute = shallowRef<RouteLocationNormalized>()
export const initialRouteFailed = shallowRef(false)

router.beforeEach(async (to) => {
  pendingRoute.value = to
  if (!to.meta.requiresAuth) return

  await waitForClerk()

  if (!auth.isAuthenticated.value) {
    return { name: 'sign-in', query: { returnTo: to.fullPath } }
  }
})

router.afterEach(to => {
  if (pendingRoute.value === to) pendingRoute.value = undefined
})

router.onError((_error, to) => {
  if (pendingRoute.value === to) pendingRoute.value = undefined
  if (!router.currentRoute.value.matched.length) initialRouteFailed.value = true
})

export default router
