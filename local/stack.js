import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { RouterView, createRouter, createWebHistory } from 'vue-router'
import MapView from '@/views/MapView.vue'
import i18n from '@/i18n'
import '@/style.css'
import 'maplibre-gl/dist/maplibre-gl.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/monitor' },
    { path: '/monitor/:section(houses|activity|inventory|map|watchlist|analytics)?', component: () => import('@/views/MonitorView.vue') },
    { path: '/map', name: 'map', component: MapView },
  ],
})
const app = createApp(RouterView)
app.use(createPinia()).use(router).use(i18n)
router.isReady().then(() => {
  app.mount('#app')
  document.getElementById('screen-loader')?.remove()
})
