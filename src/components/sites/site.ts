import { category, portalName, type AddressOffer } from '@/api/adresLocations'
import { fetchMarketPage, key, localDay } from '@/api/monitor'
import retail, { type RetailListing } from '@/api/retailListings'
import type { Location } from '@/composables/buildingPicker'
import { askingSnapshot, inSofia, siteFor, type ShopSite, type SiteEvidence } from '../monitor/shopSite'

export const criteria = [
  'Frontage',
  'Depth',
  'Floor',
  'Access',
  'Deliveries',
  'Parking',
  'Permitted use evidence',
  'Ventilation',
  'Utilities',
  'Lease constraints',
] as const
export const stages = {
  lead: 'Lead',
  check: 'To verify',
  shortlist: 'Shortlisted',
  accepted: 'Accepted',
  rejected: 'Rejected',
  archived: 'Archived',
}
type Checks = Record<(typeof criteria)[number], { required: boolean; status: 'pass' | 'fail' | 'unknown' }>
export interface SiteSource {
  kind: 'rent' | 'sale' | 'manual'
  key: string
  label: string
  observedAt: string
  original?: Location
  savedPin?: boolean
  asking?: ReturnType<typeof askingSnapshot>
  status: string
}
export interface Evidence {
  point?: Location
  address: string
  building: string
  unit: string
  entrance: string
  source: string
  evidence: SiteEvidence
  reviewer: string
  date: string
}
export interface SiteDocument {
  schema: 1
  name: string
  district: string
  stage: keyof typeof stages
  location: Evidence
  corrections: { prior: Evidence; changedAt: string }[]
  sources: SiteSource[]
  history: SiteSource[]
  visits: { date: string; note: string }[]
  costs: { rent: string; extras: string; estimate: string; upfront: string; vat: 'included' | 'excluded' | 'unknown' }
  checks: Checks
  format: string
  requirements: string
  nextAction: string
  due: string
  notes: string
  decision: string
  decisions?: { stage: keyof typeof stages; reason: string; changedAt: string }[]
}
export interface SiteRow {
  id: string
  revision: number
  updatedAt: string
  data: SiteDocument
}
export interface Seed {
  name?: string
  district?: string
  address?: string
  point?: Location
  source?: SiteSource
}

export function fromOffer(offer: AddressOffer, sale: boolean, pins: ShopSite[]): Seed {
  const { lat, lng } = offer.originalPin === undefined ? offer : (offer.originalPin ?? { lat: null, lng: null })
  const pin = !sale && siteFor(pins, offer)
  return {
    name: [category(offer), offer.neighborhood].filter(Boolean).join(' · '),
    district: offer.neighborhood ?? '',
    point: pin ? { lat: pin.lat, lng: pin.lng } : undefined,
    source: {
      key: key(offer),
      kind: sale ? 'sale' : 'rent',
      label: portalName(offer.source) + ' · ' + offer.offer_id,
      original: lat != null && lng != null ? { lat, lng } : undefined,
      observedAt: offer.scraped_at ?? '',
      status: offer.lifecycle ?? '',
      asking: askingSnapshot(offer),
    },
  }
}

export function fromListing(l: RetailListing): Seed {
  return {
    name: l.title,
    address: l.address,
    source: {
      key: 'manual:' + l.id,
      kind: 'manual',
      label: l.title,
      original: { lat: l.lat, lng: l.lng },
      observedAt: l.updated_at ?? l.created_at ?? '',
      status: '',
      asking: {
        price_eur: l.price_eur ?? null,
        area_sqm: l.size_sqm ?? null,
        area_max_sqm: null,
        price_usd: null,
        vat: 'unknown',
        price_from: false,
      },
    },
  }
}

export function freshSite(seed: Seed = {}): SiteRow {
  const source = seed.source
  const price = source?.asking
  const rent =
    source?.kind !== 'sale' && price?.price_eur && !price.price_usd && !price.price_from ? String(price.price_eur) : ''
  const point = seed.point && inSofia(seed.point) ? { lat: seed.point.lat, lng: seed.point.lng } : undefined
  return {
    id: crypto.randomUUID(),
    revision: 0,
    updatedAt: '',
    data: {
      schema: 1,
      name: (seed.name ?? '').slice(0, 120),
      district: seed.district ?? '',
      stage: 'lead',
      location: {
        address: seed.address ?? '',
        building: '',
        unit: '',
        entrance: '',
        evidence: 'candidate',
        reviewer: '',
        source: '',
        date: localDay(Date.now()),
        point,
      },
      sources: source ? [source] : [],
      history: [],
      corrections: [],
      visits: [],
      costs: { rent, extras: '', estimate: '', upfront: '', vat: rent ? price!.vat : 'unknown' },
      checks: Object.fromEntries(criteria.map((c) => [c, { required: false, status: 'unknown' }])) as Checks,
      format: '',
      requirements: '',
      nextAction: '',
      due: '',
      notes: '',
      decision: '',
    },
  }
}

export function sameSource(a: SiteSource, b: SiteSource) {
  return a.key === b.key && a.kind === b.kind
}

// A linked ad is evidence, never authority over a reviewed pin, a rent assumption or the site decision.
export function linkSource(data: SiteDocument, source: SiteSource) {
  const previous = data.sources.find((s) => sameSource(s, source))
  if (previous) {
    if (
      source.savedPin ||
      (!previous.savedPin && previous.observedAt === source.observedAt && previous.status === source.status)
    )
      return
    if (!previous.savedPin && Date.parse(previous.observedAt) > Date.parse(source.observedAt)) return
    data.history.unshift(previous)
    data.sources = data.sources.filter((s) => s !== previous)
  }
  data.sources.unshift(source)
}
export function unlinkSource(data: SiteDocument, index: number) {
  data.history.unshift(...data.sources.splice(index, 1))
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

export function placed(location: Evidence, point?: Location): Evidence {
  if (location.point?.lat === point?.lat && location.point?.lng === point?.lng) return location
  return { ...location, point, evidence: 'candidate', reviewer: '', source: '', date: localDay(Date.now()) }
}

export function recordCorrection(draft: SiteRow, prior?: Evidence): SiteRow {
  const next = clone(draft)
  const location = next.data.location
  if (
    prior &&
    (prior.point?.lat !== location.point?.lat ||
      prior.point?.lng !== location.point?.lng ||
      (['address', 'building', 'unit', 'entrance', 'source', 'evidence', 'reviewer', 'date'] as const).some(
        (k) => location[k] !== prior[k],
      ))
  ) {
    next.data.corrections.unshift({ prior: clone(prior), changedAt: new Date().toISOString() })
  }
  return next
}

export function revision(draft: SiteRow, prior?: SiteRow) {
  const row = recordCorrection(draft, prior?.data.location)
  const { stage, decision } = row.data
  if (prior?.data.stage !== stage || prior.data.decision !== decision) {
    row.data.decisions = [
      { stage, reason: decision, changedAt: new Date().toISOString() },
      ...(row.data.decisions ?? []),
    ]
  }
  return row
}

export function fit(checks: Checks) {
  const hard = criteria.map((c) => checks[c]).filter((c) => c.required)
  if (hard.some((c) => c.status === 'fail')) return 'blocked'
  if (hard.some((c) => c.status !== 'pass')) return 'pending'
  return hard.length ? 'passed' : 'unset'
}

export function amount(value: string) {
  const clean = value.trim().replace(',', '.')
  return /^\d{1,9}(\.\d{1,2})?$/.test(clean) ? Number(clean) : null
}
export function recurring(costs: SiteDocument['costs']) {
  const rent = amount(costs.rent)
  const extras = amount(costs.extras)
  return rent === null || extras === null ? null : Math.round((rent + extras) * 100) / 100
}

function validSource(s: SiteSource) {
  return (
    !!s &&
    typeof s.key === 'string' &&
    typeof s.label === 'string' &&
    typeof s.status === 'string' &&
    typeof s.observedAt === 'string' &&
    (!s.observedAt || Number.isFinite(Date.parse(s.observedAt))) &&
    ['rent', 'sale', 'manual'].includes(s.kind) &&
    (!s.original || (Number.isFinite(s.original.lat) && Number.isFinite(s.original.lng))) &&
    (!s.asking ||
      [s.asking.price_eur, s.asking.price_usd, s.asking.area_sqm, s.asking.area_max_sqm].every(
        (v) => v == null || Number.isFinite(v),
      ))
  )
}
export function validRow(row: SiteRow) {
  const data = row?.data
  return (
    typeof row?.id === 'string' &&
    Number.isSafeInteger(row.revision) &&
    row.revision >= 0 &&
    data?.schema === 1 &&
    typeof data.name === 'string' &&
    !!data.name.trim() &&
    data.name.length <= 120 &&
    ['district', 'format', 'nextAction', 'due', 'notes', 'decision', 'requirements'].every(
      (k) => typeof data[k as keyof SiteDocument] === 'string',
    ) &&
    (data.decisions === undefined ||
      (Array.isArray(data.decisions) &&
        data.decisions.every(
          (d) =>
            d &&
            Object.hasOwn(stages, d.stage) &&
            typeof d.reason === 'string' &&
            Number.isFinite(Date.parse(d.changedAt)),
        ))) &&
    Object.hasOwn(stages, data.stage) &&
    !!data.location &&
    (!data.location.point || inSofia(data.location.point)) &&
    (data.location.evidence === 'candidate' ||
      (['visit', 'contact'].includes(data.location.evidence) &&
        !!data.location.point &&
        !!data.location.source?.trim() &&
        !!data.location.reviewer?.trim() &&
        !!data.location.date)) &&
    [data.sources, data.history].every((set) => Array.isArray(set) && set.every(validSource)) &&
    Array.isArray(data.corrections) &&
    data.corrections.every((c) => c?.prior) &&
    Array.isArray(data.visits) &&
    data.visits.every((v) => v?.date && typeof v.note === 'string' && v.note.trim()) &&
    criteria.every(
      (c) =>
        typeof data.checks?.[c]?.required === 'boolean' && ['pass', 'fail', 'unknown'].includes(data.checks[c].status),
    ) &&
    !!data.costs &&
    ['included', 'excluded', 'unknown'].includes(data.costs.vat) &&
    ['rent', 'extras', 'upfront', 'estimate'].every((k) => {
      const value = data.costs[k as keyof SiteDocument['costs']]
      return value === '' || (typeof value === 'string' && amount(value) !== null)
    })
  )
}

export function fromSavedPin(pin: ShopSite): Seed {
  const name = pin.district || 'Sofia'
  return {
    name,
    district: pin.district,
    point: { lat: pin.lat, lng: pin.lng },
    source: {
      key: pin.id,
      kind: 'rent',
      label: pin.id,
      savedPin: true,
      observedAt: pin.savedAt,
      status: '',
      asking: pin.asking,
    },
  }
}

// An ad can disappear from a search without being withdrawn. Read the detail
// endpoint explicitly and never turn a failed lookup into a lifecycle event.
export async function latestSource(source: SiteSource, signal: AbortSignal, fetchPage = fetchMarketPage) {
  const [offer_source, offer] = source.key.split(':')
  if (!offer_source || !offer) throw Error()
  if (source.kind === 'manual') {
    if (offer_source !== 'manual' || !/^[0-9a-f-]{36}$/i.test(offer)) throw Error()
    const item = await retail.getListing(offer, signal)
    if (item?.id !== offer || !item.updated_at || Date.parse(item.updated_at) < Date.parse(source.observedAt))
      throw Error()
    return fromListing(item).source!
  }
  const sale = source.kind === 'sale'
  const page = await fetchPage(sale, 'detail', new URLSearchParams({ offer_source, offer }), signal)
  const match = page.offers.find((o) => key(o) === source.key)
  if (
    !match?.lifecycle ||
    !match.scraped_at ||
    (!source.savedPin && Date.parse(match.scraped_at) < Date.parse(source.observedAt))
  )
    throw Error()
  return fromOffer(match, sale, []).source!
}
