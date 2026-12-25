import { offerHit } from './mapHits'
import { computed, nextTick, ref, shallowRef, watch, type ShallowRef } from 'vue'
import * as maplibregl from 'maplibre-gl'
import { type GeoJSONSource, type LayerSpecification, type Map as LibreMap } from 'maplibre-gl'
import { stationAt, stationLayer } from './metroPopup'
import { lang } from '@/language'
import type { Period, Project, Station } from '@/data/metro/projects'
import type { Position } from '@/data/metro/locations'

const source = 'metro-plans'
const layers: LayerSpecification[] = [
  {
    id: 'metro-plans-building', source, type: 'line',
    filter: ['all', ['==', ['geometry-type'], 'LineString'], ['get', 'building']],
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [2, 1] },
  },
  {
    id: 'metro-plans-proposed', source, type: 'line',
    filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['get', 'building']]],
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [0.2, 1.65] },
  },
  {
    id: 'metro-plans-stops', source, type: 'circle', filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': ['case', ['get', 'hub'], 8, 5],
      'circle-stroke-width': 3, 'circle-stroke-color': ['get', 'color'], 'circle-color': '#fff',
    },
  },
  {
    id: 'metro-plans-labels', source, type: 'symbol', minzoom: 12,
    filter: ['==', ['geometry-type'], 'Point'],
    layout: {
      'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12,
      'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': 1,
      'text-max-width': 12,
    },
    paint: { 'text-color': '#202330', 'text-halo-color': '#fff', 'text-halo-width': 1.8 },
  },
]
const layerIds = layers.map(layer => layer.id)
type Catalogue = typeof import('@/data/metro/projects')

export function parseMetroPeriod(value: string): Period {
  return value === '2027' || value === 'all' || value === 'undated' ? value : '2028'
}

export function useMetroPlans(mapRef: ShallowRef<LibreMap | null>) {
  const visible = ref(false)
  const failed = ref(false)
  const period = ref<Period>('2028')
  const search = ref('')
  const catalogue = shallowRef<Catalogue>()
  const selected = computed(() => catalogue.value?.filterProjects(period.value, search.value) ?? [])
  const data = computed(() => catalogue.value?.geoJSON(selected.value, lang.value))
  const detail = shallowRef<{ target: HTMLElement, projects: Project[], mobile: boolean, station?: Station }>()
  let popup: maplibregl.Popup | undefined

  async function inspect(project: Project, lngLat: Position, station?: Station, focus = false) {
    const map = mapRef.value
    if (!map || !catalogue.value || !visible.value) return
    popup?.remove()
    const projects = station?.hub
      ? catalogue.value.projects.filter(p => p.stops.some(s => s.hub === station.hub))
      : [project]
    const target = document.createElement('div')
    const mobile = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
    detail.value = { projects, target, mobile, station }
    await nextTick() // Measure the Vue content before MapLibre picks a popup anchor.
    if (detail.value?.target !== target || !visible.value || mapRef.value !== map) return
    // Keep the marker and evidence together above the mobile navigation bar.
    if (mobile || focus) {
      map.easeTo({
        center: lngLat,
        zoom: focus ? Math.max(map.getZoom(), 14) : map.getZoom(),
        offset: mobile ? [0, Math.max(0, map.getContainer().clientHeight / 2 - 120)] : [170, 0],
      })
    }
    popup = new maplibregl.Popup({ maxWidth: 'min(285px, 85vw)', offset: 12, focusAfterOpen: false })
      .setLngLat(lngLat).setDOMContent(target).addTo(map)
    popup.once('close', () => { detail.value = undefined; popup = undefined })
  }

  function focus(project: Project, station: Station) {
    const lngLat = catalogue.value?.position(station)
    if (lngLat) void inspect(project, lngLat, station, true)
  }

  watch([visible, mapRef], async ([show, map], _, onCleanup) => {
    if (!show || !map) return
    failed.value = false
    let disposed = false
    let hovering = false
    const subscriptions: { unsubscribe: () => void }[] = []
    function fail(error: unknown) {
      if (disposed) return
      console.warn('Metro plans unavailable', error)
      failed.value = true
      visible.value = false
    }
    onCleanup(() => {
      disposed = true
      popup?.remove()
      detail.value = undefined
      subscriptions.forEach(s => s.unsubscribe())
      if (hovering) map.getCanvas().style.cursor = ''
      for (const id of [...layerIds].reverse()) if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(source)) map.removeSource(source)
    })
    const sync = () => {
      if (disposed || !data.value) return
      try {
        const existing = map.getSource<GeoJSONSource>(source)
        if (existing) existing.setData(data.value)
        else map.addSource(source, {
          type: 'geojson', data: data.value,
          attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
        })
        const before = map.getLayer(stationLayer) ? stationLayer : undefined
        for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer, before)
      } catch (error) {
        fail(error)
      }
    }
    try {
      catalogue.value ??= await import('@/data/metro/projects')
      if (disposed) return
      sync()
      if (disposed) return
      const stop = watch(data, sync)
      const close = watch(selected, () => popup?.remove())
      subscriptions.push(
        { unsubscribe: stop }, { unsubscribe: close },
        map.on('style.load', sync),
        map.on('click', layerIds, e => {
          if (stationAt(map, e.point)) return
          const props = e.features?.[0]?.properties
          const project = selected.value.find(p => p.id === props?.project)
          if (!project) return
          const station = project.stops.find(s => (s.hub ?? s.id) === props?.id)
          offerHit(map, e, station ? 85 : 55, project.title[lang.value],
            () => void inspect(project, [e.lngLat.lng, e.lngLat.lat], station))
        }),
        map.on('mouseenter', layerIds, () => { hovering = true; map.getCanvas().style.cursor = 'pointer' }),
        map.on('mouseleave', layerIds, () => { hovering = false; map.getCanvas().style.cursor = '' }),
      )
    } catch (error) {
      fail(error)
    }
  }, { flush: 'sync' })

  function toggle() {
    visible.value = !visible.value
    if (!visible.value) search.value = ''
  }
  return { visible, toggle, failed, period, search, catalogue, selected, detail, focus }
}
