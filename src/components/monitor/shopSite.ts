import type { LocationQuery } from 'vue-router'
import { defaults, key, type Filters } from '@/api/monitor'
import { category, type AddressOffer } from '@/api/adresLocations'
import { businessSelector } from '@/businessSelector'
import { commercialKind } from '@/composables/commercialListings'
import type { Location } from '@/composables/buildingPicker'
import { portals, readMonitor } from '@/api/monitorLink'

// Use the same filter fields as saved searches, inventory, alerts and analytics.
export function shopSearch(area: number, tolerance: number, budget: number, district: string) {
  if (!Number.isInteger(area) || area < 1 || area > 100000 || ![0, 10, 20, 30].includes(tolerance) ||
      !Number.isInteger(budget) || budget < 1 || budget > 10000000) return
  return { ...defaults(), type: 'Shop', district,
    min: String(area * (100 - tolerance) / 100), max_area: String(area * (100 + tolerance) / 100),
    max: String(budget) }
}

export function shopTargets(filters: Filters) {
  const min = Number(filters.min), max = Number(filters.max_area)
  const area = (min + max) / 2
  const tolerance = Math.round((max - min) * 50 / area)
  const budget = Number(filters.max)
  const search = shopSearch(area, tolerance, budget, filters.district)
  if (search && Number(search.min) === min && Number(search.max_area) === max)
    return { area, tolerance, budget, district: filters.district }
  return { area: 100, tolerance: 0, budget: 2000, district: filters.district }
}

// Only fields the shop customer can see and edit may constrain these results.
export function readShopFinder(q: LocationQuery, now: number) {
  const { min, max_area, max, district, offer } = q
  const state = readMonitor({ min, max_area, max, district, offer, market: 'rent' }, now)
  const targets = shopTargets(state.filters)
  state.filters = shopSearch(targets.area, targets.tolerance, targets.budget, targets.district)!
  return state
}

export const nearbyCategories = [
  { id: 'grocery store', label: 'Grocery stores' }, { id: 'barbershop', label: 'Barbershops' },
  { id: 'gym', label: 'Gyms' }, { id: 'carwash', label: 'Car washes' },
] as const
export type NearbyBusiness = Location & { id: string; name: string; seen: string | null; metres: number }
export interface NearbyRow {
  category: string
  count: number | null
  latest: string | null
  records: number
  businesses: NearbyBusiness[]
}

export function inSofia(p: Location) {
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
    p.lat >= 42.55 && p.lat <= 42.85 && p.lng >= 23.15 && p.lng <= 23.6
}
export function readSite(lat: string, lng: string): Location | undefined {
  const point = { lat: Number(lat.trim().replace(',', '.')), lng: Number(lng.trim().replace(',', '.')) }
  if (![lat, lng].every(s => /^\d{2}([.,]\d+)?$/.test(s.trim())) || !inSofia(point)) return
  return point
}
export const evidenceOptions = [
  { value: 'candidate', label: 'Possible location' },
  { value: 'contact', label: 'Confirmed with advertiser' },
  { value: 'visit', label: 'Visited in person' },
] as const
export type SiteEvidence = typeof evidenceOptions[number]['value']
export function askingSnapshot(offer: AddressOffer) {
  const { price_eur, price_usd, price_from, area_sqm, area_max_sqm, vat } = offer
  return { price_eur: price_eur ?? null, price_usd: price_usd ?? null, price_from: !!price_from,
    area_sqm: area_sqm ?? null, area_max_sqm: area_max_sqm ?? null, vat: vat ?? 'unknown' }
}
export interface ShopSite extends Location {
  id: string
  district: string
  evidence: SiteEvidence
  savedAt: string
  signature: string
  asking?: ReturnType<typeof askingSnapshot>
}

export function signature(offer: AddressOffer) {
  // A changing price alone does not move the shop.
  return JSON.stringify([category(offer), offer.neighborhood, offer.area_sqm, offer.area_max_sqm, offer.floor, offer.url])
}
// Old dedicated shop pins predate the JSON signature. Keep them available
// while respecting the actual captured category when the signature has one.
export function pinCategory(pin: ShopSite) {
  try {
    const fields = JSON.parse(pin.signature)
    if (Array.isArray(fields) && typeof fields[0] === 'string') return fields[0]
  } catch { /* legacy shop pin */ }
  return 'Shop'
}
export function visiblePin(pin: ShopSite) {
  return !businessSelector || !!commercialKind(pinCategory(pin))
}
export function siteFor(sites: ShopSite[], offer: AddressOffer) {
  return sites.find(s => s.id === key(offer) && s.signature === signature(offer))
}
export function validSite(site: ShopSite) {
  if (!site || !inSofia(site) || typeof site.id !== 'string') return false
  const ask = site.asking
  if (ask != null && (typeof ask !== 'object' ||
    ![ask.price_eur, ask.price_usd, ask.area_sqm, ask.area_max_sqm].every(v => v == null || Number.isFinite(v)) ||
    (ask.price_from != null && typeof ask.price_from !== 'boolean') ||
    !['included', 'excluded', 'unknown'].includes(ask.vat ?? 'unknown'))) return false
  const [portal, id, ...extra] = site.id.split(':')
  return !extra.length && portals.includes(portal ?? '') && /^[1-9]\d{0,18}$/.test(id ?? '') &&
    typeof site.district === 'string' && typeof site.signature === 'string' &&
    typeof site.savedAt === 'string' && Number.isFinite(Date.parse(site.savedAt)) &&
    evidenceOptions.some(e => e.value === site.evidence)
}

// Only an explicit comparison link includes coordinates. No listing keys,
// evidence, private notes or account information travel with the link.
export function siteMap(sites: Location[]) {
  if (!sites.length || sites.length > 5 || !sites.every(inSofia)) return
  const pins = sites.map(s => [s.lng, s.lat])
  const centre = (k: keyof Location) => sites.reduce((sum, s) => sum + s[k], 0) / sites.length
  const span = Math.max(...sites.map(s => Math.max(Math.abs(s.lng - centre('lng')), Math.abs(s.lat - centre('lat')))))
  return { path: '/business', query: { pins: JSON.stringify(pins),
    lat: centre('lat').toFixed(6), lng: centre('lng').toFixed(6),
    zoom: sites.length === 1 ? '17' : String(Math.max(9, Math.min(15, Math.floor(Math.log2(65 / Math.max(span, 0.001)))))),
    ...(sites.length > 1 ? { compare: '1' } : {}) } }
}
