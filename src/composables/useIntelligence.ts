import { businessSelector } from '@/businessSelector'
import {
  nextTick,
  onScopeDispose,
  reactive,
  ref,
  shallowRef,
  watch,
  type ShallowRef,
} from 'vue'
import {
  addProtocol,
  removeProtocol,
  Marker,
  Popup,
  type Map as LibreMap,
  type MapMouseEvent,
  type MapGeoJSONFeature,
  type Subscription,
} from 'maplibre-gl'
import { lang } from '@/language'
import type { useCommercialSearch } from './useCommercialSearch'
import { askingPrices } from './askingPrices'
import { populationLayers, reviewDue } from './layerCatalog'
import type { useReferenceLayers } from './useReferenceLayers'
import { offerHit } from './mapHits'
import {
  streetSection,
  type StreetSection,
  footfallSource,
  nearestStreet,
  streetLayers,
  streetStyle,
} from './streetFootfall'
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
  const streetCard = shallowRef<{ target: HTMLElement; point: StreetSection }>()
  const referenceStreet = shallowRef<StreetSection>()
  watch(referenceStreet, (point, _, cleanup) => {
    const map = instance.value
    if (!point || !map || !businessSelector) return
    const element = document.createElement('span')
    element.className = 'street-reference'
    element.textContent = 'A'
    element.setAttribute('aria-hidden', 'true')
    const marker = new Marker({ element }).setLngLat(point.center).addTo(map)
    cleanup(() => marker.remove())
  })
  function compare(point?: StreetSection) {
    referenceStreet.value = point
    close()
  }
  let popup: Popup | undefined
  function close() {
    popup?.remove()
    popup = undefined
    streetCard.value = undefined
  }
  async function show(
    map: LibreMap,
    event: MapMouseEvent,
    key: IntelKey,
    title: string,
    lines: string[],
    href: string,
    street?: MapGeoJSONFeature,
  ) {
    close()
    const def = details[key]
    const root = document.createElement('article')
    root.className = street ? 'context-card street-card' : 'context-card'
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
    if (street) {
      const target = document.createElement('div')
      root.append(target)
      streetCard.value = {
        target,
        point: streetSection(street, event.lngLat.toArray()),
      }
      // Measure after Vue mounts the bilingual evidence card in the popup.
      await nextTick()
      if (streetCard.value?.target !== target || instance.value !== map) return
    } else {
      for (const line of lines) add('div', line)
      add('div', say(def.note, lang.value))
    }
    if (reviewDue(def.review))
      add('div', bg ? 'Необходима е нова проверка' : 'Source review overdue')
    const a = document.createElement('a')
    a.href = href
    a.rel = 'noopener noreferrer'
    a.target = '_blank'
    a.textContent =
      (street
        ? bg
          ? 'Метод и източници'
          : 'Method and sources'
        : def.source) + ' ↗'
    root.append(a)
    commercialSearch.append(root, event.lngLat)
    const mobile = matchMedia('(max-width: 767px), (pointer: coarse)').matches
    const canvas = map.getContainer()
    const dock = canvas.closest('.content-wrapper')?.querySelector('.dock.open')
    // A tall card near the centre can overflow both vertical anchors.
    // Prefer a free side on desktop and leave room for expanded details.
    const inset = !mobile && dock ? dock.clientWidth + 20 : 0
    const { x, y } = event.point
    let anchor: 'bottom' | 'left' | 'right' | undefined
    if (mobile) anchor = 'bottom'
    else if (street) {
      const room = Math.min(y, canvas.clientHeight - y)
      if (room >= Math.min(280, 0.27 * window.innerHeight + 50)) {
        if (canvas.clientWidth - x >= 370) anchor = 'left'
        else if (x - inset >= 370) anchor = 'right'
      }
      if (!anchor) {
        const height = Math.max(y, canvas.clientHeight - y) - 90
        root.style.setProperty(
          '--available-height',
          Math.max(130, height) + 'px',
        )
      }
    }
    popup = new Popup({
      className: 'context-popup',
      maxWidth: street ? 'min(342px, 90vw)' : 'min(300px, 84vw)',
      offset: 8,
      anchor,
      padding: {
        top: mobile ? 70 : 38,
        bottom: mobile ? 90 : 36,
        left: inset,
      },
    })
      .setLngLat(event.lngLat)
      .setDOMContent(root)
      .addTo(map)
    if (street) {
      const active = popup
      popup.once('close', () => {
        if (popup === active) streetCard.value = undefined
      })
    }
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
        const features =
          key === 'StreetFootfall'
            ? nearestStreet(map, e, layers)
            : map.queryRenderedFeatures(e.point, { layers })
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
            show(
              map,
              e,
              key,
              title,
              lines,
              href,
              key === 'StreetFootfall' ? feature : undefined,
            ),
          )
        }
      }
    }
  }
  function clear(key: IntelKey, map: LibreMap | null) {
    if (key === 'StreetFootfall') referenceStreet.value = undefined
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
      if (!cached && key !== 'StreetFootfall') {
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
        if (layer.id.startsWith('basemap-'))
          return (
            key === 'StreetFootfall' &&
            layer.type === 'symbol' &&
            layer['source-layer'] === 'transportation_name'
          )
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
        if (key === 'StreetFootfall') {
          map.addSource(id, footfallSource(window.location.origin))
        } else {
          const source = asFeatures(key, data)
          const osm = ['Destinations', 'Crossings', 'Entrances'].includes(key)
          const attribution = osm
            ? '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>'
            : def.source
          map.addSource(id, { type: 'geojson', data: source, attribution })
        }
        const definitions = featureLayers(key, options)
        rendered.set(
          key,
          definitions.map((layer) => layer.id),
        )
        for (const layer of definitions)
          map.addLayer(
            layer,
            layer.type === 'circle' || layer.type === 'symbol'
              ? undefined
              : before,
          )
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
  watch(
    () => options.streetBy,
    (by) => {
      const map = instance.value
      const id = sourceId('StreetFootfall')
      if (!map || !enabled.has('StreetFootfall') || !map.getLayer(id)) return
      const { order, color, width } = streetStyle(by)
      map.setLayoutProperty(id, 'line-sort-key', order)
      map.setPaintProperty(id, 'line-color', color)
      map.setPaintProperty(id, 'line-width', width)
    },
  )
  watch(
    [() => options.footfall, () => options.minPlaces, () => options.streetBy],
    ([min, minPlaces, by]) => {
      const map = instance.value
      if (!map || !enabled.has('StreetFootfall')) return
      close()
      const source = sourceId('StreetFootfall')
      for (const layer of streetLayers(source, min, minPlaces, by))
        if ('filter' in layer && map.getLayer(layer.id))
          map.setFilter(layer.id, layer.filter)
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
    streetCard,
    referenceStreet,
    compare,
    toggle,
    retry: load,
  }
}
