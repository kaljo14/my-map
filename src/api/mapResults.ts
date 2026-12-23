import { mapOffer, type AddressOffer } from './adresLocations'

export type Bounds = [west: number, south: number, east: number, north: number]
export type Point = [lng: number, lat: number]
export interface MapPick {
  center: Point
  ids: Set<string>
}

export const offerId = (offer: AddressOffer) => offer.source + ':' + offer.offer_id

// Always start from the full filtered inventory, never the previous viewport.
export function mapResults(offers: AddressOffer[], bounds?: Bounds, pick?: MapPick) {
  const scale = Math.cos((pick?.center[1] ?? 0) * Math.PI / 180)
  const rows = []
  for (const offer of offers) {
    const pin = mapOffer(offer)
    if (!pin) continue
    const { lng, lat } = pin
    if (bounds && (lng < bounds[0] || lat < bounds[1] || lng > bounds[2] || lat > bounds[3])) continue
    const picked = !!pick?.ids.has(offerId(offer))
    const distance = pick ? Math.hypot((lng - pick.center[0]) * scale, lat - pick.center[1]) : 0
    rows.push({ offer, picked, distance })
  }
  if (pick) rows.sort((a, b) => Number(b.picked) - Number(a.picked) || a.distance - b.distance)
  return rows.map(row => row.offer)
}

// District inventory is already filtered by the server. Keep area-only
// listings and off-screen offers reachable even after a marker click.
export function districtResults(offers: AddressOffer[], pick?: MapPick) {
  if (!pick) return offers
  return [...mapResults(offers, undefined, pick), ...offers.filter(o => !mapOffer(o))]
}
