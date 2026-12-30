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
  type ExpressionSpecification,
  type MapGeoJSONFeature,
  type LayerSpecification,
} from 'maplibre-gl'
import { lang, regionalLocale } from '@/language'
import { businessSelector } from '@/businessSelector'
import { API_CONFIG } from '@/api/config'
import { offerHit } from './mapHits'
import { askingPrices } from './askingPrices'
import {
  censusFill,
  censusFilter,
  censusMetric,
  censusReading,
} from './censusAge'

import {
  isPopulationLayer,
  populationLayers,
  referenceEntries as entries,
  reviewDue,
  worldPopSource,
} from './layerCatalog'

type Key = (typeof entries)[number]['key']
const geojsonLoaders = {
  Population2026: () => import('@/data/context/population2026.json'),
  RailwayStations: () => import('@/data/context/rail.json'),
  Cycleways: () => import('@/data/context/cycleways.json'),
  CyclingPlanned: () => import('@/data/context/cycling-planned.json'),
  HealthFacilities: () => import('@/data/context/health.json'),
}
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

// Traffic ranges from under 2,000 to over 4 million. Each tenfold
// increase adds 1.5 px so smaller stations remain distinguishable.
const stationRadius: ExpressionSpecification = [
  'case',
  ['has', 'passengers'],
  [
    'interpolate',
    ['linear'],
    ['log10', ['max', 1, ['get', 'passengers']]],
    3,
    4,
    7,
    10,
  ],
  5,
]

function stationLabel(): ExpressionSpecification {
  return [
    'case',
    ['has', 'passengers'],
    [
      'concat',
      ['get', 'name'],
      '\n',
      [
        'number-format',
        ['get', 'passengers'],
        { locale: regionalLocale.value },
      ],
      text(' passengers · ', ' пътници · '),
      ['get', 'passengerYear'],
    ],
    ['get', 'name'],
  ]
}

function card(key: Key, f: MapGeoJSONFeature, age: string) {
  const p = f.properties
  const entry = entries.find((e) => e.key === key)!
  const label: string = entry[lang.value]
  const result = {
    title: String(p.name || label),
    highlight: '',
    source: undefined as { url: string; action: string } | undefined,
    subtitle: label,
    lines: [] as string[],
    url: '',
    action: '',
  }
  if (key === 'Population2026') {
    result.title =
      '≈ ' + count(p.population) + ' ' + text('residents', 'жители')
    result.subtitle = text('2026 estimate · 1 km²', 'Оценка за 2026 г. · 1 км²')
    result.lines = [
      text(
        'Modeled residential population.',
        'Моделна оценка на постоянно живеещите.',
      ),
    ]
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
    if (p.passengers != null) {
      const total = count(p.passengers)
      result.highlight = text(
        `${total} passengers in ${p.passengerYear}`,
        `${total} пътници през ${p.passengerYear} г.`,
      )
      result.lines.push(
        text('Arrivals', 'Пристигнали') + ' · ' + count(p.arrivals),
        text('Departures', 'Заминали') + ' · ' + count(p.departures),
      )
      result.source =
        p.passengerYear === 2016
          ? {
              url: 'https://vizia.sofia.bg/wp-content/uploads/2018/01/Доклад_Транспорт.pdf#page=156',
              action: text('NRIC · Vision for Sofia', 'НКЖИ · Визия за София'),
            }
          : {
              url: 'https://api.sofiaplan.bg/datasets/602',
              action: text('BDZ · SofiaPlan', 'БДЖ · Софияплан'),
            }
    } else {
      result.lines.push(
        text('Passenger counts unavailable.', 'Липсват данни за броя пътници.'),
      )
    }
    result.lines.push(
      text('Scheduled train', 'Влак по разписание') +
        ' ' +
        String(p.train) +
        ' · 24.12.2026',
      text(
        'Check the timetable for your date.',
        'Проверете разписанието за датата на пътуване.',
      ),
    )
    result.url = 'https://razpisanie.bdz.bg/' + lang.value
    result.action = text('Check trains', 'Разписание на БДЖ')
  } else if (key === 'CyclingPlanned') {
    result.subtitle = label + ' · 2020'
    result.lines.push(
      text('Planned length', 'Планирана дължина') +
        ' ≈ ' +
        count(p.metres) +
        text(' m', ' м'),
      text(
        'SofiaPlan proposal from 2020. Current status unverified.',
        'Предложение на Софияплан от 2020 г. Текущият статус не е потвърден.',
      ),
    )
    if (p.note)
      result.lines.push(text('Plan note', 'Бележка от плана') + ' · ' + p.note)
    result.url = 'https://api.sofiaplan.bg/datasets/146'
    result.action = text('SofiaPlan data', 'Данни на Софияплан')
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
  commercialSearch?: ReturnType<typeof useCommercialSearch>,
) {
  const focused = ref(0)
  const enabled = reactive<Record<Key, boolean>>({
    Population2026: false,
    Census2021: false,
    RailwayStations: false,
    Cycleways: false,
    CyclingPlanned: false,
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
  const ids = (key: Key) => {
    const id = 'context-' + key
    return key === 'RailwayStations'
      ? [id, id + '-labels', id + '-hit']
      : [id, id + '-labels']
  }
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
  watch(lang, () => {
    close()
    const map = instance.value
    const id = ids('RailwayStations')[1]!
    if (map?.getLayer(id))
      map.setLayoutProperty(id, 'text-field', stationLabel())
  })
  watch(
    () => askingPrices.visible,
    (visible) => {
      if (visible)
        for (const key of populationLayers) if (enabled[key]) toggle(key)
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
        key === 'Census2021' ? undefined : (await geojsonLoaders[key]()).default
      if (instance.value !== map) return
      const color = entries.find((x) => x.key === key)!.color
      const population = isPopulationLayer(key)
      const cycling = key === 'Cycleways' || key === 'CyclingPlanned'
      const sourceLayer = 'sofia_census_2021'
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
              API_CONFIG.MARTIN_BASE_URL + '/' + sourceLayer + '/{z}/{x}/{y}',
            ],
          })
      }
      const input = data
        ? { source: id }
        : { source: id, 'source-layer': sourceLayer }
      const targets = [id]
      let layer: LayerSpecification
      let before: string | undefined
      if (population) {
        layer = {
          id,
          ...input,
          type: 'fill',
          minzoom: 8,
          paint: {
            'fill-color': censusFill(key === 'Census2021' ? age.value : ''),
            'fill-opacity': 0.57,
            'fill-outline-color': color,
          },
        }
        before = map
          .getStyle()
          .layers.find((x) => !x.id.startsWith('basemap-'))?.id
      } else if (cycling) {
        layer = {
          id,
          ...input,
          type: 'line',
          paint: {
            'line-width': 4,
            'line-color': color,
            ...(key === 'CyclingPlanned' ? { 'line-dasharray': [2, 1.5] } : {}),
          },
        }
        // Keep the solid line visible through the gaps whichever layer loads first.
        if (key === 'Cycleways' && map.getLayer('context-CyclingPlanned'))
          before = 'context-CyclingPlanned'
      } else {
        const railway = key === 'RailwayStations'
        layer = {
          id,
          ...input,
          type: 'circle',
          minzoom: key === 'HealthFacilities' ? 12 : 0,
          paint: {
            'circle-color': railway
              ? ['case', ['has', 'passengers'], color, 'white']
              : color,
            'circle-radius': railway ? stationRadius : 6,
            'circle-stroke-width': 2,
            'circle-stroke-color': railway
              ? ['case', ['has', 'passengers'], 'white', color]
              : 'white',
          },
        }
      }
      map.addLayer(layer, before)
      if (cycling) {
        map.addLayer({
          id: id + '-labels',
          ...input,
          type: 'line',
          paint: { 'line-width': 18, 'line-opacity': 0 },
        })
        targets.push(id + '-labels')
      } else if (key === 'RailwayStations') {
        // Keep a consistent touch target even for the quietest stops.
        map.addLayer({
          id: id + '-hit',
          ...input,
          type: 'circle',
          paint: { 'circle-radius': 12, 'circle-opacity': 0 },
        })
        map.addLayer({
          id: id + '-labels',
          ...input,
          type: 'symbol',
          minzoom: 12,
          layout: {
            'text-font': ['Noto Sans Regular'],
            'text-field': stationLabel(),
            'text-size': 12,
            'text-anchor': 'top',
            'text-offset': [0, 1.2],
            'text-max-width': 16,
          },
          paint: {
            'text-color': '#172033',
            'text-halo-color': 'white',
            'text-halo-width': 2,
          },
        })
        targets.push(id + '-labels', id + '-hit')
      }
      map.on('click', targets, (e) => {
        const f = e.features?.[0]
        if (!f || !enabled[key]) return
        const info = card(key, f, age.value)
        offerHit(
          map,
          e,
          population ? 25 : cycling ? 48 : 89,
          info.title,
          () => {
            close()
            const root = document.createElement('article')
            root.className = 'context-card'
            for (const [tag, value] of [
              ['small', info.subtitle],
              ['strong', info.title],
              ...(info.highlight ? [['b', info.highlight]] : []),
              ...info.lines.map((v) => ['div', v]),
            ] as [string, string][]) {
              const el = document.createElement(tag)
              el.textContent = value
              root.appendChild(el)
            }
            for (const link of [info.source, info]) {
              if (!link) continue
              const a = document.createElement('a')
              a.href = link.url
              a.target = '_blank'
              a.rel = 'noopener noreferrer'
              a.textContent = link.action + ' ↗'
              root.appendChild(a)
            }
            commercialSearch?.append(root, e.lngLat)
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
