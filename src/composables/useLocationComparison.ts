import { ref, computed } from 'vue'
import { distance, type Location } from './buildingPicker'
import type { Place } from '@/api/places'

export interface ComparisonPin extends Location {
  id: string
  index: number
}

type PlaceRecord = Pick<Place, 'place_id' | 'name' | 'lat' | 'lng' | 'business_status' | 'scraped_at'>

export interface ComparisonCategory {
  config: { category: string }
  places: PlaceRecord[]
  isLoading: boolean
  error: string | null
}

// Use the full category response, independent of layer visibility, chain filters and polygons.
export function compareCategory(category: ComparisonCategory, sites: Location[]) {
  if (category.isLoading) return { status: 'Loading…' } as const
  if (category.error) return { status: 'Failed' } as const

  const records = category.places.filter(p =>
    p.business_status === 'OPERATIONAL' && Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && p.lat !== 0 && p.lng !== 0)
  // The Sofia API can serialize a missing coordinate as zero. An empty or unusable
  // category provides no evidence about business density.
  if (!records.length) return { status: 'No data' } as const

  const latest = records.reduce((max, place) => {
    const at = Date.parse(place.scraped_at ?? '')
    return Number.isFinite(at) && at > max ? at : max
  }, -Infinity)
  const nearby = sites.map(site => records.flatMap(place => {
    const metres = distance(site, place)
    return metres <= 500 ? [{ place, metres }] : []
  }).sort((a, b) => a.metres - b.metres))
  return { status: 'ready', nearby, latest } as const
}

const pins = ref<ComparisonPin[]>([])
const isPinMode = ref(false)
const isComparisonOpen = ref(false)
const pinCount = computed(() => pins.value.length)
let pinCounter = 0

function addPin(lat: number, lng: number): ComparisonPin {
  const pin = { id: 'pin-' + ++pinCounter, lat, lng, index: pins.value.length + 1 }
  pins.value = [...pins.value, pin]
  return pin
}

function removePin(id: string) {
  pins.value = pins.value.filter(p => p.id !== id).map((p, i) => ({ ...p, index: i + 1 }))
  if (pins.value.length < 2) isComparisonOpen.value = false
}

function clearPins() {
  pins.value = []
  isPinMode.value = false
  isComparisonOpen.value = false
}

function togglePinMode() {
  isPinMode.value = !isPinMode.value
}

function openComparison() {
  if (pins.value.length >= 2) isComparisonOpen.value = true
}

function closeComparison() {
  isComparisonOpen.value = false
}

export function useLocationComparison() {
  return {
    pins,
    isPinMode,
    isComparisonOpen,
    pinCount,
    addPin,
    removePin,
    clearPins,
    togglePinMode,
    openComparison,
    closeComparison,
  }
}
