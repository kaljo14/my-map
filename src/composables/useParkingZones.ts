import { computed, nextTick, ref, shallowRef, watch, type ShallowRef } from 'vue'
import maplibregl, { type GeoJSONSource, type LayerSpecification, type Map as LibreMap } from 'maplibre-gl'
import { lang } from '@/language'
import { parkingFeatures, type Area, type ParkingFilters, type PlanFilter } from '@/data/parking/zones'
import { stationAt } from './metroPopup'
import { pickingBuilding } from './buildingPicker'

const source = 'sofia-parking'
const hatch = 'parking-stripes'
const layers: LayerSpecification[] = [
  {
    id: 'parking-current-fill', source, type: 'fill',
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['has', 'base']],
    paint: { 'fill-color': ['get', 'base'], 'fill-opacity': 0.26 },
  },
  {
    id: 'parking-current-outline', source, type: 'line',
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['has', 'base']],
    paint: { 'line-color': ['get', 'base'], 'line-width': 1.4 },
  },
  {
    id: 'parking-plan-fill', source, type: 'fill',
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['get', 'planned']],
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.16 },
  },
  {
    id: 'parking-plan-stripes', source, type: 'fill',
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['get', 'planned']],
    paint: { 'fill-pattern': hatch, 'fill-opacity': 0.28 },
  },
  {
    id: 'parking-plan-outline', source, type: 'line',
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['get', 'planned']],
    paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] },
  },
  {
    id: 'parking-weekend-border', source, type: 'line',
    filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': '#825800', 'line-width': 7 },
  },
  {
    id: 'parking-weekend', source, type: 'line',
    filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-dasharray': [3, 1] },
  },
  {
    id: 'parking-weekend-hit', source, type: 'line',
    filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-width': 20, 'line-opacity': 0 },
  },
  {
    id: 'parking-labels', source, type: 'symbol', minzoom: 11,
    filter: ['==', ['geometry-type'], 'Point'],
    layout: {
      'text-field': ['step', ['zoom'], ['get', 'label'], 14, ['get', 'name']],
      'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-padding': 4,
    },
    paint: { 'text-color': '#16283c', 'text-halo-color': '#fff', 'text-halo-width': 1.8 },
  },
]
const ids = layers.map(layer => layer.id)
const interactive = ['parking-current-fill', 'parking-plan-fill', 'parking-weekend-hit', 'parking-labels']

// The hatch distinguishes suspended changes even with both layers enabled.
function addHatch(map: LibreMap) {
  if (map.hasImage(hatch)) return
  const data = new Uint8Array(16 * 16 * 4)
  for (let i = 0; i < 256; i++) {
    if ((i % 16 + Math.floor(i / 16)) % 16 < 3) data.set([42, 64, 86, 255], i * 4)
  }
  map.addImage(hatch, { width: 16, height: 16, data })
}

function mobileMap() {
  return window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
}
function leftPadding(map: LibreMap) {
  const dock = map.getContainer().closest('.content-wrapper')?.querySelector('.dock.open')
  return dock && !mobileMap() ? dock.clientWidth + 24 : 0
}

export type ParkingDetail = { target: HTMLElement, area: Area, mobile: boolean, opened: Date }

export function useParkingZones(mapRef: ShallowRef<LibreMap | null>) {
  const showParkingZones = ref(false)
  const showBlueZone = ref(true)
  const showGreenZone = ref(true)
  const showParkingPlans = ref(false)
  const plan = ref<PlanFilter>('all')
  const failed = ref(false)
  const focused = ref(0)
  const areas = shallowRef<Area[]>()
  const detail = shallowRef<ParkingDetail>()
  const visible = computed(() => showParkingZones.value || showParkingPlans.value)
  const filters = computed<ParkingFilters>(() => {
    const current: ParkingFilters['current'] = []
    if (showParkingZones.value && showBlueZone.value) current.push('blue')
    if (showParkingZones.value && showGreenZone.value) current.push('green')
    return { current, proposed: showParkingPlans.value ? plan.value : undefined }
  })
  const data = computed(() => parkingFeatures(areas.value ?? [], filters.value, lang.value))
  let popup: maplibregl.Popup | undefined

  function close() {
    popup?.remove()
    popup = undefined
    detail.value = undefined
  }

  async function inspect(map: LibreMap, area: Area, location: maplibregl.LngLat) {
    close()
    const target = document.createElement('div')
    const mobile = mobileMap()
    detail.value = { area, target, mobile, opened: new Date() }
    await nextTick()
    if (detail.value?.target !== target || mapRef.value !== map) return
    popup = new maplibregl.Popup({
      maxWidth: 'min(320px, 88vw)', className: 'parking-popup', offset: 9,
      padding: { left: leftPadding(map), bottom: 40 }, focusAfterOpen: false,
      anchor: mobile ? 'bottom' : undefined,
    }).setLngLat(location).setDOMContent(target).addTo(map)
    // Keep the close button below the mobile search bar. On desktop a tall
    // comparison can span more than half the canvas, whichever anchor wins.
    const container = map.getContainer().getBoundingClientRect()
    const box = popup.getElement().getBoundingClientRect()
    if (mobile) {
      const offset = Math.min(container.height / 2 - 95, Math.max(100, box.height + 70 - container.height / 2))
      map.easeTo({ center: location, offset: [0, offset], duration: 300 })
    } else {
      const dy = Math.min(0, box.top - container.top - 12) || Math.max(0, box.bottom - container.bottom + 35)
      if (dy) map.panBy([0, dy], { duration: 250 })
    }
    popup.once('close', () => { detail.value = undefined; popup = undefined })
  }

  function focus(value: PlanFilter) {
    plan.value = value
    close()
    const map = mapRef.value
    if (!map || !areas.value) return
    const bounds = new maplibregl.LngLatBounds()
    for (const area of areas.value) {
      if (!area.plan || (value !== 'all' && area.plan !== value)) continue
      const shape = area.geometry
      const points = shape.type === 'LineString' ? shape.coordinates
        : shape.type === 'Polygon' ? shape.coordinates.flat() : shape.coordinates.flat(2)
      for (const point of points) bounds.extend(point as [number, number])
    }
    if (mobileMap()) focused.value++
    map.fitBounds(bounds, { duration: 550, padding: { top: 55, left: leftPadding(map) + 32, bottom: 90, right: 40 }, maxZoom: 15.8 })
  }

  watch([visible, mapRef], async ([show, map], _, cleanup) => {
    if (!show || !map) return
    failed.value = false
    const listeners: { unsubscribe: () => void }[] = []
    let disposed = false
    let hovering = false
    cleanup(() => {
      disposed = true
      close()
      listeners.forEach(s => s.unsubscribe())
      if (hovering) map.getCanvas().style.cursor = ''
      for (const id of [...ids].reverse()) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(source)) map.removeSource(source)
      if (map.hasImage(hatch)) map.removeImage(hatch)
    })
    function fail(error: unknown) {
      if (disposed) return
      console.warn('Parking map unavailable', error)
      failed.value = true
      showParkingPlans.value = showParkingZones.value = false
    }
    const sync = () => {
      if (disposed) return
      try {
        addHatch(map)
        const existing = map.getSource<GeoJSONSource>(source)
        if (existing) existing.setData(data.value)
        else map.addSource(source, {
          type: 'geojson', data: data.value, tolerance: 0.1,
          attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
        })
        const before = map.getStyle().layers.find(layer => !layer.id.startsWith('basemap-') && !ids.includes(layer.id))
        for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer, before?.id)
      } catch (error) {
        fail(error)
      }
    }
    try {
      areas.value ??= (await import('../data/parking/areas')).areas
      if (disposed) return
      sync()
      if (disposed) return
      listeners.push(
        { unsubscribe: watch(data, sync) },
        { unsubscribe: watch(filters, close) },
        map.on('style.load', sync),
        map.on('click', interactive, e => {
          if (pickingBuilding(map) || stationAt(map, e.point)) return
          // Let markers and transit routes above the polygons take the click.
          if (map.queryRenderedFeatures(e.point).some(({ layer }) =>
            /^(metro-plans-|metro-line-|transit-stops-layer|osm-pois-layer|adres-locations-circle)/.test(layer.id))) return
          // Symbols fade after a camera jump. A label from the previous
          // viewport must never select a different street or polygon.
          const shape = e.features?.find(f => f.layer.id !== 'parking-labels')
          const id = (shape ?? e.features?.[0])?.properties.id
          const area = areas.value?.find(a => a.id === id)
          if (area) void inspect(map, area, e.lngLat)
        }),
        map.on('mouseenter', interactive, () => { hovering = true; map.getCanvas().style.cursor = 'pointer' }),
        map.on('mouseleave', interactive, () => { hovering = false; map.getCanvas().style.cursor = '' }),
      )
    } catch (error) {
      fail(error)
    }
  }, { flush: 'sync' })

  function toggleParkingZones() { showParkingZones.value = !showParkingZones.value }
  function toggleBlueZone() { showBlueZone.value = !showBlueZone.value }
  function toggleGreenZone() { showGreenZone.value = !showGreenZone.value }
  function toggleParkingPlans() {
    showParkingPlans.value = !showParkingPlans.value
    if (!showParkingPlans.value) plan.value = 'all'
  }
  return {
    showParkingZones, showBlueZone, showGreenZone, showParkingPlans, plan,
    toggleParkingZones, toggleBlueZone, toggleGreenZone, toggleParkingPlans,
    detail, focus, focused, failed, ready: computed(() => !!areas.value),
  }
}
