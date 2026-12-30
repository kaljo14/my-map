import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { RouterView, createRouter, createWebHistory } from 'vue-router'
import MapView from '@/views/MapView.vue'
import { businessRoutes, registerWorkspaceRoutes } from '@/router/business'
import { monitorRoutes } from '@/router/monitor'
import i18n from '@/i18n'
import '@/style.css'
import 'maplibre-gl/dist/maplibre-gl.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/monitor/houses', redirect: '/monitor?market=sale&houses=all' },
    ...businessRoutes,
    // Keep the guest shortcut at / while allowing public help links to open.
    {
      path: '/', name: 'home', component: () => import('@/views/LandingView.vue'),
      beforeEnter: (to, from) => !to.hash && !from.matched.length ? '/monitor' : true,
    },
    { path: '/features', name: 'features', component: () => import('@/views/FeaturesView.vue') },
    ...monitorRoutes,
    { path: '/map', name: 'map', component: MapView },
  ],
})
registerWorkspaceRoutes(router)
const app = createApp(RouterView)
app.use(createPinia()).use(router).use(i18n)
router.isReady().then(() => {
  app.mount('#app')
  document.getElementById('screen-loader')?.remove()
})
