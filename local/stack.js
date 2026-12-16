import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import MapView from '@/views/MapView.vue'
import { useLayerStore } from '@/stores/layerStore'
import i18n from '@/i18n'
import '@/style.css'
import 'maplibre-gl/dist/maplibre-gl.css'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/map' },
    { path: '/map', name: 'map', component: MapView },
  ],
})
const app = createApp(MapView)
app.use(createPinia()).use(router).use(i18n)
const layers = useLayerStore()
watch(
  () => layers.mapInstance,
  map => {
    if (!map) return
    layers.toggleAdresLocations()
    layers.toggleRetailListings()
  },
  { once: true },
)
router.isReady().then(() => app.mount('#app'))

// Only read the local projection here. The Compose scheduler collects independently.
function refreshAddress() {
  if (!document.hidden && layers.adresLocations.showAdresLocations) {
    layers.adresLocations.refresh(layers.mapInstance)
  }
}
window.setInterval(refreshAddress, 60_000)
document.addEventListener('visibilitychange', refreshAddress)
