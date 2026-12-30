import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import en from '../src/locales/en.json' with { type: 'json' }

// Render the entire signed-in sidebar, including closed sections and search
// chips. Supply an active business category to detect accidental indexing.
for (const path of ['/map', '/business']) {
  test(path + ' renders only the layers and tools in its workspace', async t => {
    const vite = await createServer({
      root: fileURLToPath(new URL('../', import.meta.url)),
      configFile: false,
      plugins: [vue()],
      resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
      server: { middlewareMode: true, hmr: false, watch: null, ws: false },
      optimizeDeps: { noDiscovery: true },
    })
    t.after(() => vite.close())
    const original = globalThis.window
    globalThis.window = Object.assign(new EventTarget(), {
      location: new URL(path, 'http://localhost'),
      matchMedia: () => ({ matches: false }),
    })
    t.after(() => { globalThis.window = original })
    const load = name => vite.ssrLoadModule('/src/' + name)
    const { default: Panel } = await load('components/map/AnalysisPanel.vue')
    const { useLayerStore } = await load('stores/layerStore.ts')
    const { lang } = await load('language.ts')
    const { isAuthenticated } = await load('services/auth.ts')
    lang.value = 'en'
    isAuthenticated.value = true
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: Panel }],
    })
    await router.push(path)
    const pinia = createPinia()
    const app = createSSRApp(Panel, {
      tab: 'layers', isMobile: false,
      placeTypes: [{ category: 'gym', emoji: 'gym', labelKey: 'showGyms', visible: true }],
      enableClustering: true, groceryTagFilters: [], isDrawingMode: false,
      isAddListingMode: false, hasActivePolygon: false, pins: [], pinCount: 0,
      isPinMode: false, isComparisonOpen: false,
    })
    app.use(pinia).use(router).use(createI18n({ legacy: false, locale: 'en', messages: { en } }))
    const store = app.runWithContext(() => useLayerStore(pinia))
    store.osmPois.showOsmPois = true
    store.reference.enabled.Census2021 = true
    const html = await renderToString(app)
    for (const label of [
      'Surface transport', 'Metro Lines', 'Population 2026', 'Population 2021',
      'OSM POIs', 'Education', 'Spatial Tools',
    ]) assert.ok(html.includes(label), label)
    assert.equal(html.includes('Draw an area for OSM POIs'), path === '/map')
    for (const label of [
      'Location intelligence', 'Manual retail', 'Add property', 'Gyms',
      'Pedestrian traffic by street',
      'Shops &amp; services', 'Food &amp; drink', 'Location Comparison', 'Shade cells by',
      '/business/sites#retail-sites', '/business/shops',
    ]) assert.equal(html.includes(label), path === '/business', label)
  })
}
