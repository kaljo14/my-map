import { shallowRef, type ShallowRef } from 'vue'
import type { LngLatLike, Map as LibreMap } from 'maplibre-gl'
import { listingDistricts } from '@/api/listingDistricts'
import { tr } from '@/language'
import { businessSelector } from '@/businessSelector'
import { closeCards } from './mapHits'

// Adjacent tiles can repeat one neighbourhood name. Never silently choose
// between multiple boundary labels or conflicting inventory names.
export function matchedDistrict(labels: string[], names: string[]) {
  const unique = [...new Set(labels)]
  if (unique.length !== 1 || !unique[0]) return
  return listingDistricts(names).get(unique[0])
}

export function useCommercialSearch(
  instance: ShallowRef<LibreMap | null>,
  districts: () => string[],
) {
  const request = shallowRef<{ district?: string }>()
  function at(point: LngLatLike) {
    const map = instance.value
    if (!businessSelector || !map) return
    const id = 'listing-district'
    const labels = map.getLayer(id)
      ? map
          .queryRenderedFeatures(map.project(point), { layers: [id] })
          .map((f) => String(f.properties.label ?? ''))
      : []
    const district = matchedDistrict(labels, districts())
    return {
      label:
        (district
          ? tr('Find properties in') + ' ' + district
          : tr('Open commercial listings')) + ' →',
      open() {
        if (map !== instance.value) return
        closeCards(map)
        request.value = { district }
      },
    }
  }
  function append(root: HTMLElement, point: LngLatLike) {
    const action = at(point)
    if (!action) return
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'commercial-search'
    button.textContent = action.label
    button.addEventListener('click', action.open)
    root.appendChild(button)
  }
  return { request, at, append }
}
