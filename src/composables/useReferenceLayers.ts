import type { useCommercialSearch } from './useCommercialSearch'
import {
  computed,
  onScopeDispose,
  reactive,
  ref,
  watch,
  type ShallowRef,
} from 'vue'
import * as maplibregl from 'maplibre-gl'
import {
  type Map as LibreMap,
  type MapGeoJSONFeature,
  type LayerSpecification,
} from 'maplibre-gl'
import { lang, regionalLocale } from '@/language'
import { businessSelector } from '@/businessSelector'
import TilesAPI from '@/api/tiles'
import { API_CONFIG } from '@/api/config'
import { offerHit } from './mapHits'
import { askingPrices } from './askingPrices'
import { censusFill, censusFilter, censusMetric, censusReading } from './censusAge'

import {
  isPopulationLayer,
  populationLayers,
  referenceEntries as entries,
  reviewDue,
  worldPopSource,
} from './layerCatalog'
import { listingDistricts } from '@/api/listingDistricts'
type Key = (typeof entries)[number]['key']
const text = (en: string, bg: string) => (lang.value === 'bg' ? bg : en)
const count = (value: unknown) =>
  value == null ? '—' : Number(value).toLocaleString(regionalLocale.value)
const kinds: Record<string, [string, string]> = {
  pharmacy: ['Pharmacy', 'Аптека'],
  clinic: ['Clinic', 'Клиника'],
  doctors: ['Doctors', 'Лекари'],
  hospital: ['Hospital', 'Болница'],
  dentist: ['Dentist', 'Стоматолог'],
}

function card(
  key: Key,
  f: MapGeoJSONFeature,
  districts: string[],
  sale: boolean,
  age: string,
) {
  const p = f.properties
  const entry = entries.find((e) => e.key === key)!
  const label: string = entry[lang.value]
  const result = {
    title: String(p.name || p.label || label),
    subtitle: label,
    lines: [] as string[],
    url: '',
    action: '',
  }
  if (key === 'Neighborhoods') {
    result.lines = [
      text('SofiaPlan boundary · 2019', 'Граница по Софияплан · 2019'),
    ]
    const district = listingDistricts(districts).get(result.title)
    result.url = district
      ? (businessSelector ? '/business' : '/map') +
        '?panel=listings&browse=open&tab=inventory&market=' +
        (sale ? 'sale' : 'rent') +
        '&district=' +
        encodeURIComponent(district)
      : 'https://api.sofiaplan.bg/datasets/297'
    result.action = district
      ? sale
        ? text('Explore sales', 'Виж продажбите')
        : text('Explore rentals', 'Виж наемите')
      : text('Source geometry', 'Изходни граници')
  } else if (key === 'Population2026') {
    result.title = '≈ ' + count(p.population) + ' ' + text('residents', 'жители')
    result.subtitle = text('2026 estimate · 1 km²', 'Оценка за 2026 г. · 1 км²')
    result.lines = [text('Modeled residential population.', 'Моделна оценка на постоянно живеещите.')]
    result.url = worldPopSource
    result.action = 'WorldPop Global2'
  } else if (key === 'Census2021') {
    const metric = censusMetric(age)
    const total =
      p.population == null
        ? text('Count withheld', 'Непубликуван брой')
        : count(p.population) + ' ' + text('residents', 'жители')
    result.title = metric.id
      ? metric[lang.value] + ' · ' + censusReading(age, p, regionalLocale.value)
      : total
    result.subtitle = text('2021 census · 1 km²', 'Преброяване 2021 · 1 км²')
    if (businessSelector) {
      result.lines = [
        ...(metric.id ? [total] : []),
        '0–14 · ' + count(p.youth),
        '15–64 · ' + count(p.adult),
        '65+ · ' + count(p.senior),
        text(
          'Age totals may differ due to statistical protection.',
          'Сборът може да се различава поради статистическа защита.',
        ),
      ]
    }
    result.lines.push(
      text(
        '© European Union 2026 · cropped and reprojected',
        '© Европейски съюз 2026 · изрязани и препроектирани данни',
      ),
    )
    result.url =
      'https://ec.europa.eu/eurostat/web/gisco/geodata/population-distribution/population-grids'
    result.action = 'Eurostat GISCO'
  } else if (key === 'RailwayStations') {
    result.lines = [
      text('Scheduled train', 'Влак по разписание') + ' ' + String(p.train),
      text('SofiaPlan location · 2021', 'Местоположение по Софияплан · 2021'),
      text(
        'BDZ timetable checked on 24 Dec 2026. Confirm your travel date.',
        'Разписание на БДЖ от 24.12.2026 г. Проверете деня на пътуване.',
      ),
    ]
    result.url = 'https://razpisanie.bdz.bg/' + lang.value
    result.action = text('Check trains', 'Разписание на БДЖ')
  } else {
    if (key === 'HealthFacilities') {
      result.subtitle =
        kinds[String(p.kind)]?.[lang.value === 'bg' ? 1 : 0] || label
      result.lines.push(
        text(
          'Check opening hours and services directly.',
          'Проверете работното време и услугите на място.',
        ),
      )
    } else {
      result.title = String(p.name || text('Cycleway', 'Велоалея'))
      result.lines.push(
        count(p.metres) +
          ' ' +
          text('m · mapped segment', 'м · нанесена отсечка'),
        p.direction === 'yes'
          ? text('One way', 'Еднопосочна')
          : p.direction === 'no'
            ? text('Two way', 'Двупосочна')
            : text('Direction unconfirmed', 'Непотвърдена посока'),
      )
      const surface: Record<string, string> = {
        asphalt: 'асфалт',
        paved: 'павирана',
        paving_stones: 'плочи',
        concrete: 'бетон',
        gravel: 'чакъл',
        compacted: 'трамбована',
        unpaved: 'без настилка',
      }
      if (p.surface)
        result.lines.push(
          text('Surface', 'Настилка') +
            ' · ' +
            ((lang.value === 'bg' && surface[p.surface]) ||
              String(p.surface).replaceAll('_', ' ')),
        )
    }
    result.lines.push('© OpenStreetMap · 19.12.2026')
    result.url = 'https://www.openstreetmap.org/' + p.osm
    result.action = text('View source', 'Виж източника')
  }
  if (reviewDue(entry.review))
    result.lines.push(
      text('Source review overdue', 'Необходима е нова проверка'),
    )
  return result
}

export function useReferenceLayers(
  instance: ShallowRef<LibreMap | null>,
  districts: () => string[],
  sale: () => boolean,
  commercialSearch?: ReturnType<typeof useCommercialSearch>,
) {
  const focused = ref(0)
  const enabled = reactive<Record<Key, boolean>>({
    Neighborhoods: false,
    Population2026: false,
    Census2021: false,
    RailwayStations: false,
    Cycleways: false,
    HealthFacilities: false,
  })
  const errors = reactive(new Set<Key>())
  const pending = reactive(new Set<Key>())
  const missing = reactive(new Set<Key>())
  const outside = ref(false)
  const zoom = ref(0)
  const threshold = ref(0)
  const selectedAge = ref('')
  const age = computed({
    get: () => (businessSelector ? selectedAge.value : ''),
    set: (value: string) => {
      if (businessSelector) selectedAge.value = value
    },
  })
  const facility = ref('')
  const ids = (key: Key) => ['context-' + key, 'context-' + key + '-labels']
  const types = computed(() =>
    Object.entries(kinds).map(([v, n]) => ({
      value: v,
      label: n[lang.value === 'bg' ? 1 : 0],
    })),
  )
  let active: { key: Key; popup: maplibregl.Popup } | undefined
  const close = () => {
    active?.popup.remove()
    active = undefined
  }
  onScopeDispose(close)
  watch(
    () => askingPrices.visible,
    (visible) => {
      if (visible)
        for (const key of populationLayers)
          if (enabled[key]) toggle(key)
    },
  )
  function update(map: LibreMap, key: Key) {
    for (const id of ids(key)) {
      if (!map.getLayer(id)) continue
      map.setLayoutProperty(id, 'visibility', enabled[key] ? 'visible' : 'none')
      if (isPopulationLayer(key))
        map.setFilter(
          id,
          censusFilter(key === 'Census2021' ? age.value : '', threshold.value),
        )
      if (key === 'HealthFacilities')
        map.setFilter(
          id,
          facility.value ? ['==', ['get', 'kind'], facility.value] : null,
        )
    }
  }
  watch(age, (value) => {
    const map = instance.value
    const id = ids('Census2021')[0]!
    if (map?.getLayer(id)) {
      map.setPaintProperty(id, 'fill-color', censusFill(value))
      update(map, 'Census2021')
    }
    if (active?.key === 'Census2021') close()
  })
  watch([threshold, facility], () => {
    const map = instance.value
    if (map)
      for (const k of [...populationLayers, 'HealthFacilities'] as const)
        update(map, k)
    close()
  })
  watch(instance, (map, _, cleanup) => {
    if (!map) return
    zoom.value = map.getZoom()
    const locate = () => {
      outside.value = !map.getBounds().intersects([
        [23.06, 42.46],
        [23.66, 42.91],
      ])
    }
    locate()
    const handlers = [
      map.on('moveend', locate),
      map.on('zoomend', () => {
        zoom.value = map.getZoom()
      }),
      map.on('error', (e) => {
        if ('sourceId' in e)
          for (const { key } of entries)
            if (e.sourceId === ids(key)[0]) errors.add(key)
      }),
      map.on('idle', () => {
        for (const { key } of entries) {
          const id = ids(key)[0]!
          if (!enabled[key] || !map.getLayer(id)) continue
          if (map.queryRenderedFeatures({ layers: [id] }).length)
            missing.delete(key)
          else missing.add(key)
        }
      }),
    ]
    cleanup(() => {
      close()
      handlers.forEach((h) => h.unsubscribe())
    })
  })
  async function load(key: Key, map: LibreMap) {
    if (pending.has(key)) return
    const id = ids(key)[0]!
    if (map.getLayer(id)) {
      if (errors.delete(key)) {
        const source = map.getSource(id)
        if (source?.type === 'vector') {
          const vector = source as maplibregl.VectorTileSource
          vector.setTiles([...vector.tiles])
        }
      }
      update(map, key)
      return
    }
    pending.add(key)
    errors.delete(key)
    try {
      const data =
        key === 'Cycleways'
          ? (await import('@/data/context/cycleways.json')).default
          : key === 'HealthFacilities'
            ? (await import('@/data/context/health.json')).default
            : key === 'RailwayStations'
              ? (await import('@/data/context/rail.json')).default
              : key === 'Population2026'
                ? (await import('@/data/context/population2026.json')).default
                : undefined
      if (instance.value !== map) return
      const color = entries.find((x) => x.key === key)!.color
      const district = key === 'Neighborhoods'
      const population = isPopulationLayer(key)
      const sourceLayer = district
        ? 'sofiaplan_neighborhoods_tiles'
        : 'sofia_census_2021'
      if (!map.getSource(id)) {
        if (data)
          map.addSource(id, {
            type: 'geojson',
            data: data as unknown as GeoJSON.FeatureCollection,
          })
        else
          map.addSource(id, {
            type: 'vector',
            minzoom: 8,
            maxzoom: 14,
            tiles: [
              district
                ? TilesAPI.getSofiaPlanNeighborhoodsTileUrlTemplate()
                : API_CONFIG.MARTIN_BASE_URL + '/sofia_census_2021/{z}/{x}/{y}',
            ],
          })
      }
      const input = data
        ? { source: id }
        : { source: id, 'source-layer': sourceLayer }
      const targets = [id]
      const layer: LayerSpecification =
        district || population
          ? {
              id,
              ...input,
              type: 'fill',
              ...(population ? { minzoom: 8 } : {}),
              ...(district
                ? {
                    filter: [
                      '!=',
                      ['get', 'label'],
                      '---',
                    ] as maplibregl.FilterSpecification,
                  }
                : {}),
              paint: {
                'fill-color': population
                  ? censusFill(key === 'Census2021' ? age.value : '')
                  : color,
                'fill-opacity': population ? 0.57 : 0.11,
                'fill-outline-color': color,
              },
            }
          : key === 'Cycleways'
            ? {
                id,
                ...input,
                type: 'line',
                paint: { 'line-width': 4, 'line-color': color },
              }
            : {
                id,
                ...input,
                type: 'circle',
                minzoom: key === 'HealthFacilities' ? 12 : 0,
                paint: {
                  'circle-color': color,
                  'circle-radius': 6,
                  'circle-stroke-width': 2,
                  'circle-stroke-color': 'white',
                },
              }
      const before =
        district || population
          ? map.getStyle().layers.find((x) => !x.id.startsWith('basemap-'))?.id
          : undefined
      map.addLayer(layer, before)
      if (key === 'Cycleways') {
        map.addLayer({
          id: id + '-labels',
          ...input,
          type: 'line',
          paint: { 'line-width': 18, 'line-opacity': 0 },
        })
        targets.push(id + '-labels')
      } else if (district || key === 'RailwayStations') {
        map.addLayer({
          id: id + '-labels',
          ...input,
          type: 'symbol',
          ...(district
            ? {
                filter: [
                  '!=',
                  ['get', 'label'],
                  '---',
                ] as maplibregl.FilterSpecification,
              }
            : {}),
          minzoom: district ? 11 : 12,
          layout: {
            'text-font': ['Noto Sans Regular'],
            'text-field': ['get', district ? 'label' : 'name'],
            'text-size': 12,
            'text-offset': [0, 1.3],
          },
          paint: {
            'text-color': '#172033',
            'text-halo-color': 'white',
            'text-halo-width': 2,
          },
        })
        targets.push(id + '-labels')
      }
      map.on('click', targets, (e) => {
        const f = e.features?.[0]
        if (!f || !enabled[key]) return
        const info = card(key, f, districts(), sale(), age.value)
        offerHit(
          map,
          e,
          district ? 10 : population ? 25 : key === 'Cycleways' ? 48 : 89,
          info.title,
          () => {
            close()
            const root = document.createElement('article')
            root.className = 'context-card'
            for (const [tag, value] of [
              ['small', info.subtitle],
              ['strong', info.title],
              ...info.lines.map((v) => ['div', v]),
            ] as [string, string][]) {
              const el = document.createElement(tag)
              el.textContent = value
              root.appendChild(el)
            }
            const a = document.createElement('a')
            a.href = info.url
            a.target = '_blank'
            a.rel = 'noopener noreferrer'
            a.textContent = info.action + ' ↗'
            root.appendChild(a)
            commercialSearch?.append(root,e.lngLat)
            const mobile = window.matchMedia(
              '(max-width: 767px), (pointer: coarse)',
            ).matches
            const canvas = map.getContainer()
            const dock = canvas
              .closest('.content-wrapper')
              ?.querySelector('.dock.open')
            const popup = new maplibregl.Popup({
              maxWidth: 'min(300px, 84vw)',
              offset: 8,
              className: 'context-popup',
              padding: {
                top: mobile ? 70 : 38,
                left: !mobile && dock ? dock.clientWidth + 20 : 0,
                bottom: mobile ? 90 : 36,
              },
              anchor: mobile ? 'bottom' : undefined,
            })
              .setLngLat(e.lngLat)
              .setDOMContent(root)
              .addTo(map)
            active = { key, popup }
            popup.once('close', () => {
              if (active?.popup === popup) active = undefined
            })
            if (mobile) {
              focused.value++
              const offset = Math.min(
                canvas.clientHeight / 2 - 100,
                Math.max(
                  75,
                  popup.getElement().clientHeight +
                    120 -
                    canvas.clientHeight / 2,
                ),
              )
              map.easeTo({
                center: e.lngLat,
                offset: [0, offset],
                duration: 220,
              })
            }
          },
        )
      })
      map.on('mouseenter', targets, () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', targets, () => {
        map.getCanvas().style.cursor = ''
      })
      update(map, key)
    } catch {
      errors.add(key)
    } finally {
      pending.delete(key)
    }
  }
  function toggle(key: Key) {
    const map = instance.value
    if (!map) return
    enabled[key] = !enabled[key]
    if (enabled[key] && isPopulationLayer(key)) {
      askingPrices.visible = false
      for (const other of populationLayers)
        if (other !== key && enabled[other]) toggle(other)
    }
    if (active?.key === key) close()
    if (enabled[key]) void load(key, map)
    else update(map, key)
  }
  function retry(key: Key) {
    if (instance.value && enabled[key]) void load(key, instance.value)
  }
  return {
    entries,
    focused,
    enabled,
    toggle,
    retry,
    errors,
    pending,
    missing,
    zoom,
    outside,
    threshold,
    age,
    facility,
    types,
  }
}
