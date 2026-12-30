import { mdiBus, mdiTram, mdiBusElectric } from '@mdi/js'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import * as maplibregl from 'maplibre-gl'
import { type Map as LibreMap, type GeoJSONSource, type LngLatLike } from 'maplibre-gl'
import http from '@/api/httpClient'
import { businessSelector } from '@/businessSelector'
import { lang } from '@/language'
import { badgeLayout } from './mapBadges'
import { offerHit } from './mapHits'
import {
  colors,
  modeName,
  nameOf,
  network,
  sofiaDate,
  stopTrips,
  TRANSIT_TYPES,
  validDay,
  type Pattern,
  type SurfaceDay,
} from './surfaceService'

const badges = {
  bus: { path: mdiBus, color: colors.bus },
  tram: { path: mdiTram, color: colors.tram },
  trolleybus: { path: mdiBusElectric, color: colors.trolleybus },
}

// Keep digits and background in one sprite so adjacent platforms never
// paint two counts on top of each other. Share it across the whole style.
function hourlyBadge(map: LibreMap, mode: keyof typeof badges, count: number) {
  const key = count === 0 ? 'quiet' : mode + '-' + count
  const id = 'transit-' + key
  if (map.hasImage(id)) return key
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 78
  const ctx = canvas.getContext('2d')!
  ctx.scale(3, 3)
  ctx.beginPath()
  ctx.roundRect(1, 1, 24, 24, 6)
  ctx.fillStyle = count === 0 ? '#59616f' : colors[mode]
  ctx.fill()
  ctx.strokeStyle = ctx.fillStyle = '#fff'
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.font = 'bold 12px system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(count), 13, 13, 21)
  map.addImage(id, ctx.getImageData(0, 0, 78, 78), { pixelRatio: 3 })
  return key
}
const stops = 'transit-stops'
const lines = 'surface-lines'
const icons = 'transit-stops-layer'
const labels = 'transit-stop-labels'
const paths = 'surface-routes'
const hit = 'surface-routes-hit'

export interface SurfaceDetail {
  target: HTMLElement
  mobile: boolean
  platform?: string
  patterns: Pattern[]
}

export function useTransitStops(includeHourly = businessSelector) {
  const showTransitStops = ref(false)
  const showSurfaceLines = ref(false)
  const activeTypes = ref<string[]>([...TRANSIT_TYPES])
  const selectedRoute = ref('')
  // Shared links and UI controls both write this value. Ordinary maps
  // always retain their all-day route and platform view.
  const requestedHour = ref<number | null>(null)
  const serviceHour = computed({
    get: () => requestedHour.value,
    set: (hour: number | null) => {
      if (includeHourly) requestedHour.value = hour
    },
  })
  const day = shallowRef<SurfaceDay>()
  const today = ref(sofiaDate(new Date()))
  const visible = computed(() => showTransitStops.value || showSurfaceLines.value)
  const selection = computed(() => day.value && network(day.value, activeTypes.value, selectedRoute.value))
  const mapRef = shallowRef<LibreMap | null>(null)
  const detail = shallowRef<SurfaceDetail>()
  const loading = ref(false)
  const failed = ref(false)
  const hours = computed(() => (includeHourly ? (day.value?.service_hours ?? 0) : 0))
  const hourlyTrips = computed(() => {
    if (!includeHourly) return
    const snapshot = day.value
    const hour = serviceHour.value
    const selected = selection.value
    if (
      !snapshot ||
      !selected ||
      hour === null ||
      hour >= hours.value ||
      hour < 0 ||
      snapshot.service_date !== today.value ||
      failed.value
    )
      return
    const counts = new Map<string, number>()
    for (const id of selected.platforms.keys()) {
      const count = stopTrips(snapshot.stops[id]!, hour, selectedRoute.value)
      if (count != null) counts.set(id, count)
    }
    return counts
  })
  const serving = computed(() => [...(hourlyTrips.value?.values() ?? [])].filter((n) => n > 0).length)
  let popup: maplibregl.Popup | undefined

  async function load() {
    if (loading.value) return
    loading.value = true
    try {
      const response = await http.get('/api/metro/surface', AbortSignal.timeout(20000))
      if (!response.ok) throw new Error('Surface schedule unavailable')
      const data: SurfaceDay = await response.json()
      if (!validDay(data, includeHourly)) throw new Error('Incomplete schedule')
      if (
        day.value?.sha256 !== data.sha256 ||
        day.value.service_date !== data.service_date ||
        (includeHourly && day.value.service_hours !== data.service_hours)
      )
        day.value = data
      failed.value = false
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }
  watch([mapRef, visible], ([map, on], _, cleanup) => {
    if (!map || !on) return
    let lastCheck = 0
    function check() {
      if (document.hidden) return
      today.value = sofiaDate(new Date())
      if (Date.now() - lastCheck < 15 * 60_000) return
      lastCheck = Date.now()
      void load()
    }
    check()
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    cleanup(() => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    })
  })

  function close() {
    popup?.remove()
    popup = undefined
    detail.value = undefined
  }

  async function open(map: LibreMap, position: LngLatLike, patterns: Pattern[], platform?: string) {
    if (map !== mapRef.value || !visible.value) return
    close()
    const target = document.createElement('div')
    const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
    detail.value = { mobile, target, patterns, platform }
    await nextTick()
    if (detail.value?.target !== target) return
    const container = map.getContainer()
    // Leave room for the header, other-feature chooser, and dock.
    const available = mobile ? container.clientHeight * 0.42 : container.clientHeight / 2 - 120
    target.style.setProperty('--surface-height', Math.max(130, Math.min(390, available)) + 'px')
    const dock = container.closest('.content-wrapper')?.querySelector('.dock.open')
    if (mobile)
      map.easeTo({
        center: position,
        offset: [0, Math.min(170, container.clientHeight * 0.24)],
      })
    popup = new maplibregl.Popup({
      padding: {
        left: !mobile && dock ? dock.clientWidth + 24 : 0,
        top: mobile ? 65 : 135,
        bottom: 40,
      },
      className: 'surface-popup',
      maxWidth: 'min(320px, 85vw)',
      offset: 14,
      focusAfterOpen: false,
    })
      .setLngLat(position)
      .setDOMContent(target)
      .addTo(map)
    popup.once('close', () => {
      detail.value = undefined
      popup = undefined
    })
  }

  watch([mapRef, day, visible], ([map, snapshot, on], _, cleanup) => {
    if (!map || !snapshot || !on) return
    const sync = () => {
      const selected = selection.value
      if (!selected) return
      const update = (id: string, data: GeoJSON.FeatureCollection) => {
        const source = map.getSource<GeoJSONSource>(id)
        if (source) source.setData(data)
        else map.addSource(id, { type: 'geojson', data })
      }
      const showLines = showSurfaceLines.value
      const showStops = showTransitStops.value
      if (showLines) {
        update(lines, {
          type: 'FeatureCollection',
          features: [...selected.shapes].map(([id, patterns]) => ({
            type: 'Feature',
            properties: { id, color: colors[patterns[0]!.mode] },
            geometry: { type: 'LineString', coordinates: snapshot.shapes[id]! },
          })),
        })
        const before = map.getLayer(labels) ? labels : undefined
        if (!map.getLayer(paths))
          map.addLayer(
            {
              id: paths,
              type: 'line',
              source: lines,
              paint: {
                'line-color': ['get', 'color'],
                'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.6, 15, 4],
                'line-opacity': 0.78,
              },
              layout: { 'line-cap': 'round', 'line-join': 'round' },
            },
            before,
          )
        if (!map.getLayer(hit))
          map.addLayer(
            {
              id: hit,
              type: 'line',
              source: lines,
              paint: { 'line-width': 17, 'line-opacity': 0 },
            },
            before,
          )
      }
      if (showStops) {
        update(stops, {
          type: 'FeatureCollection',
          features: [...selected.platforms.keys()].map((id) => {
            const s = snapshot.stops[id]!
            const count = hourlyTrips.value?.get(id)
            return {
              type: 'Feature',
              properties: {
                id,
                mode: s.mode,
                name: nameOf(s, lang.value),
                badge: count == null ? s.mode : hourlyBadge(map, s.mode, count),
              },
              geometry: { type: 'Point', coordinates: s.point },
            }
          }),
        })
        // Recreate icon sprites after a base style replacement.
        const layout = badgeLayout(map, 'transit-', badges, ['get', 'badge'])
        if (!map.getLayer(icons))
          map.addLayer({
            id: icons,
            type: 'symbol',
            source: stops,
            layout: {
              ...layout,
              visibility: 'visible',
              'icon-allow-overlap': ['step', ['zoom'], false, 14, true],
            },
          })
        map.setLayoutProperty(icons, 'icon-size', hourlyTrips.value ? 1 : layout?.['icon-size'])
        if (!map.getLayer(labels))
          map.addLayer(
            {
              id: labels,
              type: 'symbol',
              source: stops,
              minzoom: 15,
              layout: {
                'text-field': ['get', 'name'],
                'text-font': ['Noto Sans Bold'],
                'text-size': 11,
                'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
                'text-radial-offset': 1.1,
                'text-max-width': 12,
              },
              paint: {
                'text-color': '#172033',
                'text-halo-color': '#fff',
                'text-halo-width': 1.8,
              },
            },
            icons,
          )
      }
      for (const id of [paths, hit, icons, labels]) {
        if (map.getLayer(id))
          map.setLayoutProperty(
            id,
            'visibility',
            (id === paths || id === hit ? showLines : showStops) ? 'visible' : 'none',
          )
      }
    }
    sync()
    const unwatch = watch([selection, hourlyTrips, showTransitStops, showSurfaceLines, lang], () => {
      close()
      sync()
    })
    const events = [
      map.on('style.load', sync),
      map.on('click', (event) => {
        const current = selection.value
        if (!current) return
        const { point, lngLat } = event
        if (showTransitStops.value && map.getLayer(icons)) {
          const layers = [icons, labels]
          let matches = map.queryRenderedFeatures(point, { layers })
          if (!matches.length) {
            const pad = window.matchMedia('(pointer: coarse)').matches ? 12 : 4
            matches = map.queryRenderedFeatures(
              [
                [point.x - pad, point.y - pad],
                [point.x + pad, point.y + pad],
              ],
              { layers: [icons] },
            )
          }
          const ids = [...new Set(matches.map((f) => String(f.properties.id)))].filter((id) =>
            current.platforms.has(id),
          )
          const distance = (id: string) => point.dist(map.project(snapshot.stops[id]!.point))
          for (const id of ids.sort((a, b) => distance(a) - distance(b))) {
            const stop = snapshot.stops[id]!
            const name = modeName(stop.mode, lang.value) + ' · ' + nameOf(stop, lang.value) + ' · ' + (stop.code || id)
            offerHit(map, event, 90, name, () => void open(map, stop.point, current.platforms.get(id)!, id))
          }
        }
        if (showSurfaceLines.value && map.getLayer(hit)) {
          const shapes = new Set(map.queryRenderedFeatures(point, { layers: [hit] }).map((f) => f.properties.id))
          const patterns = current.visible.filter((p) => shapes.has(p.shape))
          if (patterns.length)
            offerHit(
              map,
              event,
              50,
              lang.value === 'bg' ? 'Маршрути' : 'Transit routes',
              () => void open(map, lngLat, patterns),
            )
        }
      }),
      map.on('mouseenter', [icons, labels, hit], () => {
        map.getCanvas().style.cursor = 'pointer'
      }),
      map.on('mouseleave', [icons, labels, hit], () => {
        map.getCanvas().style.cursor = ''
      }),
    ]
    cleanup(() => {
      close()
      unwatch()
      events.forEach((event) => event.unsubscribe())
      for (const id of [icons, labels, hit, paths]) if (map.getLayer(id)) map.removeLayer(id)
      for (const id of [lines, stops]) if (map.getSource(id)) map.removeSource(id)
    })
  })

  function attach(map: LibreMap | null) {
    mapRef.value = map
  }
  function toggleTransitStops(map: LibreMap | null) {
    attach(map)
    showTransitStops.value = !showTransitStops.value
  }
  function toggleSurfaceLines(map: LibreMap | null) {
    attach(map)
    showSurfaceLines.value = !showSurfaceLines.value
  }
  function toggleTransitType(type: string, map: LibreMap | null) {
    attach(map)
    activeTypes.value = activeTypes.value.includes(type)
      ? activeTypes.value.filter((t) => t !== type)
      : [...activeTypes.value, type]
    if (!selection.value?.visible.length) selectedRoute.value = ''
  }
  function chooseRoute(route: string) {
    selectedRoute.value = route
    if (route) {
      showSurfaceLines.value = true
      showTransitStops.value = true
    }
    close()
  }
  function chooseHour(hour: number | null) {
    if (!includeHourly) return
    serviceHour.value = hour
    if (hour !== null) showTransitStops.value = true
  }
  function viewStop(id: string) {
    const map = mapRef.value
    const stop = day.value?.stops[id]
    if (!map || !stop) return
    if (!selection.value?.platforms.has(id)) {
      selectedRoute.value = ''
      if (!activeTypes.value.includes(stop.mode)) activeTypes.value = [...activeTypes.value, stop.mode]
    }
    showTransitStops.value = true
    const patterns = selection.value?.platforms.get(id)
    if (!patterns) return
    map.jumpTo({ center: stop.point, zoom: Math.max(map.getZoom(), 15) })
    void nextTick(() => open(map, stop.point, patterns, id))
  }
  return {
    day,
    today,
    selectedRoute,
    serviceHour,
    hours,
    hourlyTrips,
    serving,
    chooseHour,
    showSurfaceLines,
    showTransitStops,
    activeTypes,
    TRANSIT_TYPES,
    visible,
    loading,
    failed,
    selection,
    detail,
    attach,
    load,
    toggleTransitStops,
    toggleSurfaceLines,
    toggleTransitType,
    chooseRoute,
    viewStop,
  }
}
