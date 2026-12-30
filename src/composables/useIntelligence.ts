import { businessSelector } from '@/businessSelector'
import { onScopeDispose, reactive, ref, watch, type ShallowRef } from 'vue'
import {
  addProtocol,
  removeProtocol,
  Popup,
  type Map as LibreMap,
  type MapMouseEvent,
  type Subscription,
} from 'maplibre-gl'
import { lang } from '@/language'
import type { useCommercialSearch } from './useCommercialSearch'
import { askingPrices } from './askingPrices'
import { populationLayers, reviewDue } from './layerCatalog'
import type { useReferenceLayers } from './useReferenceLayers'
import { offerHit } from './mapHits'
import {
  details,
  filters,
  isAccess,
  isGrid,
  isShaded,
  say,
  type IntelKey,
  type GridKey,
} from './intelligence'
import {
  asFeatures,
  collisionPaint,
  featureDetails,
  featureLayers,
  geometryFilter,
  sourceId,
} from './intelligenceFeatures'
import {
  cellIndex,
  displayValue,
  gridBounds,
  tileSize,
  raster,
  readGrid,
  sample,
} from './intelligenceGrid'

let nextProtocol = 0
export function useIntelligence(
  instance: ShallowRef<LibreMap | null>,
  reference: ReturnType<typeof useReferenceLayers>,
  commercialSearch: ReturnType<typeof useCommercialSearch>,
) {
  const options = reactive(filters(() => ''))
  const enabled = reactive(new Set<IntelKey>())
  const pending = reactive(new Set<IntelKey>())
  const errors = reactive(new Set<IntelKey>())
  const missing = reactive(new Set<IntelKey>())
  const focused = ref(0)
  const requests = new Map<IntelKey, AbortController>()
  const rendered = new Map<IntelKey, string[]>()
  let surface:
    { key: GridKey; values: Uint16Array; protocol: string } | undefined
  let popup: Popup | undefined
  function close() {
    popup?.remove()
    popup = undefined
  }
  function show(
    map: LibreMap,
    event: MapMouseEvent,
    key: IntelKey,
    title: string,
    lines: string[],
    href: string,
  ) {
    close()
    const def = details[key]
    const root = document.createElement('article')
    root.className = 'context-card'
    const add = (tag: string, message: string) => {
      const el = document.createElement(tag)
      el.textContent = message
      root.append(el)
    }
    const bg = lang.value === 'bg'
    add(
      'small',
      say(def.title, lang.value) +
        (isGrid(key) && key !== 'Residents100m'
          ? ' · 100 ' + (bg ? 'м' : 'm')
          : ''),
    )
    add('strong', title)
    for (const line of lines) add('div', line)
    add('div', say(def.note, lang.value))
    if (reviewDue(def.review))
      add('div', bg ? 'Необходима е нова проверка' : 'Source review overdue')
    const a = document.createElement('a')
    a.href = href
    a.rel = 'noopener noreferrer'
    a.target = '_blank'
    a.textContent = def.source + ' ↗'
    root.append(a)
    commercialSearch.append(root, event.lngLat)
    const mobile = matchMedia('(max-width: 767px), (pointer: coarse)').matches
    const canvas = map.getContainer()
    const dock = canvas.closest('.content-wrapper')?.querySelector('.dock.open')
    popup = new Popup({
      className: 'context-popup',
      maxWidth: 'min(300px, 84vw)',
      offset: 8,
      anchor: mobile ? 'bottom' : undefined,
      padding: {
        top: mobile ? 70 : 38,
        bottom: mobile ? 90 : 36,
        left: !mobile && dock ? dock.clientWidth + 20 : 0,
      },
    })
      .setLngLat(event.lngLat)
      .setDOMContent(root)
      .addTo(map)
    if (mobile) {
      focused.value++
      const offset = Math.min(
        canvas.clientHeight / 2 - 100,
        Math.max(
          75,
          popup.getElement().clientHeight + 120 - canvas.clientHeight / 2,
        ),
      )
      map.easeTo({ center: event.lngLat, offset: [0, offset], duration: 220 })
    }
  }
  function hit(map: LibreMap, e: MapMouseEvent) {
    const l = lang.value,
      bg = l === 'bg'
    for (const key of enabled) {
      if (
        pending.has(key) ||
        errors.has(key) ||
        map.getZoom() < details[key].zoom
      )
        continue
      const layers = rendered.get(key)?.filter((id) => map.getLayer(id))
      if (!layers?.length) continue
      if (isGrid(key)) {
        if (surface?.key !== key) continue
        const idx = cellIndex(e.lngLat.lng, e.lngLat.lat)
        if (idx < 0) continue
        const value = sample(surface.values, key, idx, options.average)
        const title =
          value == null
            ? bg
              ? 'Липсват данни'
              : 'No data'
            : displayValue(key, value, l)
        const lines: string[] = []
        if (isAccess(key)) {
          const size = key === 'EVAccess' ? 5 : 3
          lines.push(
            options.average
              ? (bg ? 'Средно за най-близките ' : 'Mean of the nearest ') + size
              : bg
                ? 'Най-близък обект'
                : 'Nearest facility',
          )
        }
        if (key === 'SurfaceHeat' && value != null)
          lines.push(
            (bg ? 'Наблюдения · ' : 'Observations · ') +
              surface.values[2 * idx + 1],
          )
        offerHit(map, e, 20, say(details[key].title, l) + ' · ' + title, () =>
          show(map, e, key, title, lines, details[key].url),
        )
      } else {
        const features = map.queryRenderedFeatures(e.point, { layers })
        const seen = new Set<string>()
        for (const feature of features) {
          const p = feature.properties
          const id = String(p.osm || p.id || p.record || key)
          if (seen.has(id)) continue
          seen.add(id)
          const { title, lines, href } = featureDetails(
            key,
            feature,
            l,
            options,
          )
          const priority =
            key === 'HeritageAreas'
              ? 30
              : key === 'CollisionHistory'
                ? 35
                : feature.geometry.type === 'Point'
                  ? 88
                  : 50
          offerHit(map, e, priority, title, () =>
            show(map, e, key, title, lines, href),
          )
        }
      }
    }
  }
  function clear(key: IntelKey, map: LibreMap | null) {
    requests.get(key)?.abort()
    requests.delete(key)
    pending.delete(key)
    errors.delete(key)
    missing.delete(key)
    if (map?.style) {
      for (const id of rendered.get(key) ?? [])
        if (map.getLayer(id)) map.removeLayer(id)
      if (map.getSource(sourceId(key))) map.removeSource(sourceId(key))
    }
    if (surface?.key === key) {
      removeProtocol(surface.protocol)
      surface = undefined
    }
    rendered.delete(key)
    close()
  }
  async function load(key: IntelKey, cached?: Uint16Array) {
    const map = instance.value
    if (!businessSelector || !map || !enabled.has(key)) return
    clear(key, map)
    const request = new AbortController()
    requests.set(key, request)
    pending.add(key)
    try {
      const def = details[key]
      const file =
        def.file +
        (key === 'RetailCandidates' ? '-' + options.business : '') +
        (isGrid(key) ? '.bin' : '.json')
      const url = '/intelligence/' + file + '?v=20261230'
      let data: unknown = cached
      if (!cached) {
        const res = await fetch(url, {
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
        })
        if (!res.ok) throw Error('Missing layer')
        data = isGrid(key)
          ? readGrid(key, await res.arrayBuffer())
          : await res.json()
      }
      if (request.signal.aborted || instance.value !== map) return
      const id = sourceId(key)
      const before = map.getStyle().layers.find((layer) => {
        if (layer.id.startsWith('basemap-')) return false
        // Keep thematic shading below polygons, regardless of fetch order.
        if (
          !isShaded(key) &&
          (layer.id === sourceId('CollisionHistory') ||
            layer.id === sourceId(surface?.key ?? ''))
        )
          return false
        return true
      })?.id
      if (isGrid(key)) {
        if (!(data instanceof Uint16Array)) throw Error('Missing grid')
        const values = data
        const paint = raster(values, key, options.average)
        const protocol = 'sofiagrid' + ++nextProtocol
        surface = { values, key, protocol }
        addProtocol(protocol, async ({ url }, controller) => {
          controller.signal.throwIfAborted()
          const [z, x, y] = url
            .slice(protocol.length + 3)
            .split('/')
            .map(Number)
          const pixels = paint(z!, x!, y!)
          const data = await createImageBitmap(
            new ImageData(pixels, tileSize, tileSize),
          )
          if (controller.signal.aborted) data.close()
          controller.signal.throwIfAborted()
          return { data }
        })
        map.addSource(id, {
          type: 'raster',
          tileSize,
          tiles: [protocol + '://{z}/{x}/{y}'],
          bounds: gridBounds,
          minzoom: 9,
          maxzoom: 18,
          attribution: def.source,
        })
        rendered.set(key, [id])
        map.addLayer(
          {
            id,
            source: id,
            minzoom: def.zoom,
            type: 'raster',
            paint: {
              'raster-resampling': 'nearest',
              'raster-opacity': 0.59,
              'raster-fade-duration': 0,
            },
          },
          before,
        )
      } else {
        const source = asFeatures(key, data)
        const osm = ['Destinations', 'Crossings', 'Entrances'].includes(key)
        const attribution = osm
          ? '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'
          : def.source
        map.addSource(id, { type: 'geojson', data: source, attribution })
        const definitions = featureLayers(key, options)
        rendered.set(
          key,
          definitions.map((layer) => layer.id),
        )
        for (const layer of definitions)
          map.addLayer(layer, layer.type === 'circle' ? undefined : before)
      }
    } catch {
      if (request.signal.aborted) return
      clear(key, map)
      errors.add(key)
    } finally {
      if (requests.get(key) === request) {
        requests.delete(key)
        pending.delete(key)
      }
    }
  }
  function disable(key: IntelKey) {
    enabled.delete(key)
    clear(key, instance.value)
  }
  function clearShaded() {
    for (const key of enabled) if (isShaded(key)) disable(key)
  }
  function toggle(key: IntelKey) {
    if (!businessSelector) return
    if (enabled.has(key)) return disable(key)
    if (isShaded(key)) {
      clearShaded()
      askingPrices.visible = false
      for (const other of populationLayers)
        if (reference.enabled[other]) reference.toggle(other)
    }
    enabled.add(key)
    void load(key)
  }
  watch(
    () =>
      askingPrices.visible ||
      populationLayers.some((k) => reference.enabled[k]),
    (on) => {
      if (on) clearShaded()
    },
    { flush: 'sync' },
  )
  watch(
    () => options.business,
    () => void load('RetailCandidates'),
    { flush: 'sync' },
  )
  watch(
    () => options.average,
    () => {
      for (const key of enabled)
        if (isAccess(key) && surface?.key === key)
          void load(key, surface.values)
    },
    { flush: 'sync' },
  )
  watch(
    () => [options.destination, options.geometry, options.collision],
    () => {
      close()
      const map = instance.value
      if (!map) return
      for (const id of rendered.get('Destinations') ?? [])
        if (map.getLayer(id)) map.setFilter(id, geometryFilter(options, id))
      const id = sourceId('CollisionHistory')
      if (map.getLayer(id)) {
        map.setFilter(id, ['>', ['get', options.collision], 0])
        map.setPaintProperty(id, 'fill-color', collisionPaint(options))
      }
    },
  )
  watch(lang, close)
  watch(
    instance,
    (map, _, cleanup) => {
      if (!businessSelector || !map) return
      const handlers: Subscription[] = [
        map.on('click', (e) => hit(map, e)),
        map.on('error', (e) => {
          if ('sourceId' in e)
            for (const key of enabled)
              if (e.sourceId === sourceId(key)) errors.add(key)
        }),
        map.on('idle', () => {
          for (const [key, ids] of rendered) {
            if (isGrid(key)) continue
            const layers = ids.filter((id) => map.getLayer(id))
            if (layers.length && !map.queryRenderedFeatures({ layers }).length)
              missing.add(key)
            else missing.delete(key)
          }
        }),
      ]
      for (const key of enabled) void load(key)
      cleanup(() => {
        handlers.forEach((h) => h.unsubscribe())
        for (const key of enabled) clear(key, null)
      })
    },
    { flush: 'sync' },
  )
  onScopeDispose(close)
  return {
    enabled,
    pending,
    missing,
    errors,
    options,
    focused,
    toggle,
    retry: load,
  }
}
