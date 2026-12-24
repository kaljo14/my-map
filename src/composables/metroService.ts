import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { lang, tr } from '@/language'
import api, { type MetroStopFeatureCollection } from '@/api/metro'

export const METRO_COLORS: Record<string, string> = {
  M1: '#EE3124', M2: '#0054A6', M3: '#00A651', M4: '#FFD700',
}
export const METRO_LINES = Object.keys(METRO_COLORS)

export function readMetroLines(raw: string) {
  if (raw === 'none') return []
  const selected = raw.split(',')
  const known = METRO_LINES.filter(line => selected.includes(line))
  return known.length ? known : [...METRO_LINES]
}

export function writeMetroLines(active: string[]) {
  const lines = METRO_LINES.filter(line => active.includes(line))
  if (lines.length === METRO_LINES.length) return undefined
  return lines.join(',') || 'none'
}

// All readers in the tab use one published revision. Updating this reference
// together keeps cached stop locations and the versioned Martin URL in sync.
export const service = shallowRef<MetroStopFeatureCollection>()
const failed = ref(false)
let pending: Promise<void> | undefined
let checkedAt = 0

export const revision = computed(() => service.value?.features[0]?.properties.revision || '')
export const serviceDate = computed(() => service.value?.features[0]?.properties.service_date)
export const serviceLabel = computed(() => {
  if (!service.value && !failed.value) return tr('Loading…')
  const date = serviceDate.value
  const label = date ? 'GTFS · ' + date :
    lang.value === 'bg' ? 'Няма потвърдена дата за метрото' : 'Metro service date unverified'
  if (!failed.value) return label
  return (lang.value === 'bg' ? 'Неуспешно обновяване · ' : 'Refresh failed · ') + label
})

export function loadService() {
  if (pending) return pending
  if (service.value && Date.now() - checkedAt < 15 * 60_000) return Promise.resolve()
  pending = api.getMetroStops().then(data => {
    const first = data.features[0]?.properties
    if (!first || !data.features.every(({ properties: p, geometry }) =>
      p.revision === first.revision && p.service_date === first.service_date &&
      METRO_LINES.includes(p.line) && p.stop_id && geometry.type === 'Point' &&
      geometry.coordinates.length === 2 && geometry.coordinates.every(Number.isFinite)
    )) throw new Error('Empty or inconsistent metro snapshot')
    if (!first.revision || first.revision !== revision.value) service.value = data
    checkedAt = Date.now()
    failed.value = false
  }).catch(error => {
    failed.value = true
    console.warn('Metro service unavailable', error)
  }).finally(() => { pending = undefined })
  return pending
}

export function refreshWhileVisible(visible: Ref<boolean>) {
  watch(visible, (on, _, cleanup) => {
    if (!on) return
    void loadService()
    const timer = setInterval(loadService, 15 * 60_000)
    cleanup(() => clearInterval(timer))
  })
}

export function groupStops(data: MetroStopFeatureCollection, active = METRO_LINES) {
  const groups = new Map<string, { line: string, lines: string[], name: string, coordinates: [number, number] }>()
  for (const { properties: p, geometry } of data.features) {
    if (!active.includes(p.line)) continue
    const site = groups.get(p.stop_id)
    if (!site) {
      groups.set(p.stop_id, { line: p.line, lines: [p.line], name: p.stop_name, coordinates: geometry.coordinates })
    } else if (!site.lines.includes(p.line)) site.lines.push(p.line)
  }
  return [...groups].map(([id, site]) => ({ id, ...site }))
}
