import { mapOffer, type AddressOffer } from '@/api/adresLocations'
import { distance, type Location } from './buildingPicker'

export function origin(offer: AddressOffer | undefined, pin?: Location) {
  if (offer?.hiddenPin && !offer.resolution?.building_id) return
  const p = offer ? mapOffer(offer) : pin
  if (p && p.lat > 42.5 && p.lat < 42.85 && p.lng > 23 && p.lng < 23.65) {
    return { lat: p.lat, lng: p.lng }
  }
}

export function nearest<T extends { coordinates: [number, number] }>(pin: Location, sites: T[]) {
  let best: { site: T, metres: number } | undefined
  for (const site of sites) {
    const [lng, lat] = site.coordinates
    const metres = distance(pin, { lng, lat })
    if (Number.isFinite(metres) && (!best || metres < best.metres)) best = { site, metres }
  }
  return best
}
