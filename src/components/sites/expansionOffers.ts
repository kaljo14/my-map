import { mapOffer, type AddressOffer } from '@/api/adresLocations'
import { districtKey } from '@/api/districts'
import { fetchMarketPageWithTimeout, key } from '@/api/monitor'
import { distance } from '@/composables/buildingPicker'
import { commercialKind, isCommercialOffer } from '@/composables/commercialListings'
import type { Radius, Section } from './expansion'

export type Search = {
  street: Section
  radius: Radius
  district: string
  type: string
  sale: boolean
}

export function searchParams(search: Search, unplaced: boolean) {
  const { type, district, street, radius } = search
  const kind = commercialKind(type)
  if (!kind || (unplaced && !district.trim())) throw Error('Missing filter')
  if (unplaced) return new URLSearchParams({ type: kind, district: district.trim(), location: 'none' })
  // The inventory parser takes [longitude, latitude] vertices. Use the same
  // polygon for fetching previews and for the link to the full inventory.
  const degrees = (radius * 180) / (Math.PI * 6371000)
  const east = degrees / Math.cos((street.lat * Math.PI) / 180)
  const polygon = Array.from({ length: 48 }, (_, index) => {
    const theta = (Math.PI * index) / 24
    return [+(street.lng + east * Math.cos(theta)).toFixed(7), +(street.lat + degrees * Math.sin(theta)).toFixed(7)]
  })
  return new URLSearchParams({ type: kind, location: 'mapped', polygon: JSON.stringify(polygon) })
}

export function inventoryUrl(search: Search, unplaced: boolean, offer?: AddressOffer) {
  const params = searchParams(search, unplaced)
  params.set('market', search.sale ? 'sale' : 'rent')
  if (offer) params.set('offer', key(offer))
  return '/business/listings?' + params
}

export function groupOffers(search: Search, unplaced: boolean, offers: AddressOffer[]) {
  return offers
    .flatMap((offer) => {
      if (!isCommercialOffer(offer, search.type) || offer.lifecycle !== 'active' || offer.missing_count) return []
      const pin = mapOffer(offer)
      const metres = pin ? distance(pin, search.street) : null
      if (unplaced) {
        if (pin || !search.district.trim() || districtKey(offer.neighborhood ?? '') !== districtKey(search.district))
          return []
      } else if (metres === null || !(metres <= search.radius)) return []
      return [{ offer, metres, confirmed: offer.resolution?.status === 'unit_confirmed' }]
    })
    .sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || (a.metres ?? 0) - (b.metres ?? 0))
}

export async function fetchGroup(search: Search, unplaced: boolean, signal: AbortSignal) {
  const page = await fetchMarketPageWithTimeout(search.sale, 'inventory', searchParams(search, unplaced), signal)
  const matches = groupOffers(search, unplaced, page.offers)
  return { matches: matches.slice(0, 4), more: !!page.next_offer || matches.length > 4 }
}
