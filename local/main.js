import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import MapView from '@/views/MapView.vue'
import { useLayerStore } from '@/stores/layerStore'
import { baseLayers } from '@/stores/mapConfig'
import i18n from '@/i18n'
import '@/style.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import snapshot from 'virtual:snapshot'

const { roads, places, addresses, retail, omitted } = snapshot

// Only this entry point runs with an in-memory API. No upstream proxy or tokens.
for (const layer of baseLayers.value) {
  const dark = layer.name.endsWith('Dark')
  const style = {
    version: 8,
    sources: {
      roads: {
        type: 'geojson',
        attribution: '© OpenStreetMap contributors',
        data: { type: 'MultiLineString', coordinates: roads },
      },
    },
    layers: [
      {
        id: 'ground',
        type: 'background',
        paint: { 'background-color': dark ? '#142236' : '#e3ecec' },
      },
      {
        id: 'streets',
        type: 'line',
        source: 'roads',
        paint: {
          'line-color': dark ? '#415875' : '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 15, 5],
        },
      },
    ],
  }
  layer.url =
    'data:application/json,' + encodeURIComponent(JSON.stringify(style))
}

const originalFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const url = new URL(
    input instanceof Request ? input.url : input,
    location.href,
  )
  if ((init?.method ?? input.method ?? 'GET') !== 'GET')
    return new Response(null, { status: 405 })
  if (['data:', 'blob:'].includes(url.protocol))
    return originalFetch(input, init)
  const category = url.searchParams.get('category')
  switch (url.pathname) {
    case '/api/places':
      return Response.json(
        places.filter((p) => !category || p.category === category),
      )
    case '/api/adres-locations':
      return Response.json(addresses)
    case '/api/retail-listings':
      return Response.json(retail)
    case '/api/martin/catalog':
      return Response.json([])
    default:
      return new Response(null, { status: 404 })
  }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [{ path: '/:pathMatch(.*)*', name: 'map', component: MapView }],
})
const app = createApp(MapView)
app.use(createPinia()).use(router).use(i18n)
const layers = useLayerStore()
const status = document.querySelector('#status')
watch(
  () => layers.mapInstance,
  async (map) => {
    if (!map) return
    await Promise.all([
      layers.toggleAdresLocations(),
      layers.toggleRetailListings(),
    ])
    status.textContent = 'April 2026 · read only'
    const details = document.createElement('span')
    details.textContent = ' / ' + [
      layers.adresLocations.listings.length + ' Address.bg',
      layers.retailListings.listings.length + ' BulgarianProperties (Retail)',
      omitted + ' unplaced',
      roads.length
        ? places.length + ' places'
        : 'No SQL backup · streets and places unavailable',
    ].join('   /   ')
    status.append(details)
  },
)
router.isReady().then(() => app.mount('#app'))
