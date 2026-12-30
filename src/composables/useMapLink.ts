import { businessSelector } from '@/businessSelector'
import { commercialKind } from './commercialListings'
import { lang } from '@/language'
import { filters, intelligenceParams } from './intelligence'
import { censusMetric } from './censusAge'
import { parseServiceHour } from './surfaceService'
import {
  layers,
  retiredNotice,
  parseLayerLink,
  populationLayers,
} from './layerCatalog'
import { alternatives } from './mapHits'
import { askingPrices, readAskingPrices } from './askingPrices'
import { parseGroceryTags } from './businessEvidence'
import { visiblePoiCategory } from './poiSnapshot'
import { computed, nextTick, ref, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { Map as LibreMap } from 'maplibre-gl'
import type { useLayerStore } from '@/stores/layerStore'
import { baseLayers, isDarkMap } from '@/stores/mapConfig'
import { readMetroLines, writeMetroLines } from './metroService'
import { parseParkingPlan } from '@/data/parking/zones'
import { parseMetroPeriod } from '@/composables/useMetroPlans'
import {
  field,
  portals,
  readCityMarket,
  readPick,
  writePick,
} from '@/api/monitorLink'

export function useMapLink(
  store: ReturnType<typeof useLayerStore>,
  open: Ref<boolean>,
  places: {
    config: { category: string }
    visible: boolean
    selectedTagFilters: string[]
  }[],
  togglePlace: (name: string) => void,
  clustering: Ref<boolean>,
  tools: Ref<Record<string, string | undefined>>,
) {
  const route = useRoute()
  const router = useRouter()
  const q = route.query
  const get = (name: string) => field(q, name)
  const panel = ref<'listings' | 'layers' | 'tools'>('listings')
  watch(
    () => store.metroPlans.detail,
    (detail) => {
      if (detail?.mobile) open.value = false
    },
  )
  watch(
    () => store.parking.detail,
    (detail) => {
      if (detail?.mobile) open.value = false
    },
  )
  watch(
    () => store.parking.focused,
    () => {
      open.value = false
    },
  )
  const layer = store.adresLocations
  const ready = ref(false)
  const regional = !businessSelector && q.region === 'oblast'
  if (q.panel === 'layers' || q.panel === 'tools') panel.value = q.panel
  open.value =
    ['listings', 'layers', 'tools'].includes(get('panel')) ||
    ((regional || businessSelector) && q.panel == null)
  clustering.value = !businessSelector || q.cluster !== 'off'
  baseLayers.value.forEach((item) => {
    item.visible =
      item.name === (q.base === 'dark' ? 'Minimal Dark' : 'Minimal Light')
  })

  const intel = store.intelligence
  const overlays = layers(store)
  const businessPlaces = businessSelector ? places : []
  const grocery = businessPlaces.find((p) => p.config.category === 'grocery store')
  const gym = businessPlaces.find((p) => p.config.category === 'gym')
  const transit = store.transitStops
  watch(
    () => store.reference.focused + intel.focused,
    () => {
      open.value = false
    },
  )
  watch(
    () => askingPrices.focused,
    () => {
      open.value = false
    },
  )
  watch(
    () => transit.detail,
    (detail) => {
      if (detail?.mobile) open.value = false
    },
  )
  const active = computed(() =>
    overlays.filter(([, visible]) => visible()).map(([name]) => name),
  )
  watch(
    [
      active,
      lang,
      () => Object.values(intel.options),
      () => store.reference.age,
      () => transit.serviceHour,
    ],
    () => {
      alternatives.value = []
    },
  )
  async function restoreMapLink(map: LibreMap, toolsReady: Promise<void>) {
    const { requested, retired } = parseLayerLink(get('layers'))
    retiredNotice.value = retired
    if (grocery) grocery.selectedTagFilters = parseGroceryTags(get('chains'))
    if (gym)
      gym.selectedTagFilters = ['fitness', 'other'].includes(get('sport'))
        ? [get('sport')]
        : []
    const category = get('poi')
    store.osmPois.setCategory(visiblePoiCategory(category) ? category : '')
    if (businessSelector) Object.assign(intel.options, filters(get))
    const context = store.reference
    context.age =
      businessSelector && requested.has('Census2021')
        ? censusMetric(get('age')).id
        : ''
    if (populationLayers.some((key) => requested.has(key))) {
      const min = Number(get('residents'))
      context.threshold = [1000, 5000, 10000, 15000].includes(min) ? min : 0
    }
    if (context.types.some((t) => t.value === get('facility')))
      context.facility = get('facility')
    if (requested.has('TransitStops') || requested.has('SurfaceLines')) {
      transit.serviceHour = businessSelector
        ? parseServiceHour(get('hour'))
        : null
      if (get('modes'))
        transit.activeTypes = transit.TRANSIT_TYPES.filter((type) =>
          get('modes').split(',').includes(type),
        )
      transit.selectedRoute = get('route').slice(0, 80)
    }
    readAskingPrices(
      get('pricing') ||
        (businessSelector && q.market !== 'sale' ? 'rent' : 'sale'),
      businessSelector
        ? get('kind') === 'Office' || (!get('kind') && get('type') === 'Office')
          ? 'Office'
          : 'Shop'
        : get('kind'),
      get('terms'),
      get('metric'),
    )
    askingPrices.visible = false
    if (requested.has('ParkingPlans'))
      store.parking.plan = parseParkingPlan(get('parkingPlan'))
    if (requested.has('MetroVector'))
      store.metro.activeMetroLines = readMetroLines(get('metroLines'))
    if (requested.has('MetroStops'))
      store.metroStops.activeStopLines = readMetroLines(get('metroStops'))
    if (requested.has('MetroPlans')) {
      store.metroPlans.period = parseMetroPeriod(get('metroPeriod'))
      store.metroPlans.search = get('metroQuery').slice(0, 64)
    }
    for (const [name, visible, toggle] of overlays) {
      const enabled = q.layers == null ? visible() : requested.has(name)
      if (enabled !== visible()) toggle()
    }
    for (const place of businessPlaces) {
      if (get('places').split(',').includes(place.config.category))
        togglePlace(place.config.category)
    }
    if (q.market !== 'off') {
      const camera = { center: map.getCenter(), zoom: map.getZoom() }
      const amount = (name: string) =>
        /^\d+(\.\d+)?$/.test(get(name)) ? Number(get(name)) : ''
      const initialFilters = {
        source: portals.includes(get('source')) ? get('source') : '',
        kind: businessSelector ? commercialKind(get('type')) : get('type'),
        settlement: regional ? get('settlement') : '',
        district: regional ? '' : get('district'),
        maxRent: amount('max'),
        minArea: amount('min'),
        maxArea: businessSelector ? amount('max_area') : '',
      } as const
      const buying = businessSelector
        ? q.market === 'sale'
        : regional || readCityMarket(q) === 'sale'
      void layer.toggleAdresLocations(
        map,
        buying,
        regional,
        businessSelector ? initialFilters : undefined,
      )
      if (regional && q.lat && q.lng) map.jumpTo(camera)
      if (!businessSelector) Object.assign(layer.filters, initialFilters)

      // Market and filter watchers reset the previous tab and pin.
      await nextTick()
      if (store.mapInstance !== map) return
      const tab = get('tab')
      if (
        tab === 'archive' ||
        tab === 'unplaced' ||
        tab === 'changes' ||
        tab === 'map' ||
        (tab === 'inventory' &&
          (businessSelector || regional || layer.filters.district))
      )
        layer.tab = tab
      else if (businessSelector || regional || layer.filters.district)
        layer.tab = 'inventory'
      layer.browsing =
        q.browse == null
          ? businessSelector ||
            layer.sale ||
            !!tab ||
            !!q.pick ||
            !!q.query ||
            Object.values(layer.filters).some((value) => value !== '')
          : q.browse === 'open'
      layer.picked = readPick(get('pick'))
      layer.districtSearch = get('search')
      layer.search = get('query')
      if (['0', '1', '3', '5', '10', '15', '20'].includes(get('cut')))
        layer.minimumCut = get('cut')
    }
    await toolsReady
    if (store.mapInstance === map) ready.value = true
  }

  watch(
    () => {
      if (!ready.value) return
      const f = layer.filters
      return {
        ...tools.value,
        // Old links can contain business-only keys. Overwrite those keys on
        // regular maps as well, so they cannot return with the next URL edit.
        ...intelligenceParams(
          businessSelector ? intel.enabled : new Set(),
          intel.options,
        ),
        retailPreview: undefined,
        pins: businessSelector ? tools.value.pins : undefined,
        compare: businessSelector ? tools.value.compare : undefined,
        hour:
          businessSelector &&
          (transit.showTransitStops || transit.showSurfaceLines) &&
          transit.serviceHour != null
            ? String(transit.serviceHour)
            : undefined,
        age:
          (businessSelector &&
            store.reference.enabled.Census2021 &&
            store.reference.age) ||
          undefined,
        panel: open.value
          ? panel.value
          : businessSelector || layer.oblast
            ? 'closed'
            : undefined,
        base: isDarkMap.value ? 'dark' : undefined,
        layers: active.value.join(',') || undefined,
        residents:
          (populationLayers.some((key) => store.reference.enabled[key]) &&
            store.reference.threshold) ||
          undefined,
        facility:
          (store.reference.enabled.HealthFacilities &&
            store.reference.facility) ||
          undefined,
        chains: grocery?.selectedTagFilters.join(',') || undefined,
        sport: gym?.selectedTagFilters[0] || undefined,
        poi:
          (store.osmPois.showOsmPois &&
            visiblePoiCategory(store.osmPois.activeCategoryFilter ?? '') &&
            store.osmPois.activeCategoryFilter) ||
          undefined,
        modes:
          (transit.showTransitStops || transit.showSurfaceLines) &&
          transit.activeTypes.length < 3
            ? transit.activeTypes.join(',') || 'none'
            : undefined,
        route:
          ((transit.showTransitStops || transit.showSurfaceLines) &&
            transit.selectedRoute) ||
          undefined,
        pricing: askingPrices.visible
          ? askingPrices.sale
            ? 'sale'
            : 'rent'
          : undefined,
        kind: (askingPrices.visible && askingPrices.kind) || undefined,
        terms: askingPrices.visible ? askingPrices.vat : undefined,
        metric: askingPrices.visible ? askingPrices.metric : undefined,
        metroLines: store.metro.showMetroVector
          ? writeMetroLines(store.metro.activeMetroLines)
          : undefined,
        metroStops: store.metroStops.showMetroStops
          ? writeMetroLines(store.metroStops.activeStopLines)
          : undefined,
        parkingPlan:
          store.parking.showParkingPlans && store.parking.plan !== 'all'
            ? store.parking.plan
            : undefined,
        metroPeriod: store.metroPlans.visible
          ? store.metroPlans.period
          : undefined,
        metroQuery:
          (store.metroPlans.visible && store.metroPlans.search) || undefined,
        places:
          businessPlaces
            .filter((p) => p.visible)
            .map((p) => p.config.category)
            .join(',') || undefined,
        cluster: businessSelector && !clustering.value ? 'off' : undefined,
        market: !layer.showAdresLocations
          ? 'off'
          : layer.sale
            ? 'sale'
            : 'rent',
        region: layer.oblast && layer.showAdresLocations ? 'oblast' : undefined,
        browse:
          !layer.showAdresLocations ||
          (!layer.browsing &&
            !layer.sale &&
            layer.tab === 'map' &&
            !layer.search &&
            !Object.values(f).some((value) => value !== ''))
            ? undefined
            : layer.browsing
              ? 'open'
              : 'closed',
        tab: businessSelector
          ? layer.tab === 'inventory'
            ? undefined
            : layer.tab
          : layer.tab === 'map' && !layer.oblast && !f.district
            ? undefined
            : layer.tab,
        source: f.source || undefined,
        type: f.kind || undefined,
        district: f.district || undefined,
        settlement: f.settlement || undefined,
        max: f.maxRent === '' ? undefined : f.maxRent,
        min: f.minArea === '' ? undefined : f.minArea,
        max_area: businessSelector && f.maxArea !== '' ? f.maxArea : undefined,
        cut: layer.minimumCut || undefined,
        query: layer.search || undefined,
        search: layer.districtSearch || undefined,
        pick: writePick(layer.picked),
      }
    },
    (state) => {
      if (state && route.name === (businessSelector ? 'business' : 'map'))
        void router.replace({ query: { ...route.query, ...state } })
    },
    { flush: 'post' },
  )
  return { panel, restoreMapLink }
}
