import { tr, regionalLocale } from '@/language'
import { hasMapPin, locationLabel, portalName, rentLabel, sofiaDate, type AddressOffer, type Portal } from '@/api/adresLocations'
import { localDay, type Filters, type MarketPage } from '@/api/monitor'

// Keep the API's native category values when creating links and saved searches.
export const commercialTypes = [
  { type: 'Shop', label: 'Shop' },
  { type: 'Office', label: 'Office' },
  { type: 'Заведение', label: 'Food service' },
  { type: 'Склад', label: 'Warehouse' },
]
export const typeLabel = (type: string) => tr(commercialTypes.find(item => item.type === type)?.label ?? type)

export function propertyLabels(f: Filters) {
  const labels = {
    query: tr('Search “') + f.query + '”',
    source: f.source ? portalName(f.source as Portal) : '',
    type: typeLabel(f.type),
    district: f.district,
    location: f.location ? (f.location === 'mapped' ? tr('Mapped') : tr('No pin')) : '',
    max: tr('Max €') + f.max,
    min: tr('Min ') + f.min + tr(' m²'),
    rate: tr('Max €') + f.rate + tr('/m²'),
    min_price: tr('Min €') + f.min_price,
    max_area: tr('Max ') + f.max_area + tr(' m²'),
    min_rate: tr('Min €') + f.min_rate + tr('/m²'),
    vat: tr(f.vat === 'included' ? 'VAT included' : f.vat === 'excluded' ? 'VAT excluded' : 'VAT unknown'),
  }
  return (Object.keys(labels) as Array<keyof typeof labels>)
    .filter(key => f[key] !== '' && f[key] != null)
    .map(key => ({ key, label: labels[key] }))
}

export function portalOverdue(clock: string | null | undefined, sale: boolean, now: number) {
  return !!clock && now - Date.parse(clock) > (sale ? 4 : 24) * 3600000
}

export function offerLocation(offer: AddressOffer) {
  const r = offer.resolution
  if (r?.status === 'building_confirmed' || r?.status === 'unit_confirmed') return locationLabel(r)
  if (!hasMapPin(offer)) {
    return offer.neighborhood?.trim() && !/^(sofia|софия)$/iu.test(offer.neighborhood.trim())
      ? tr('Neighborhood only') : tr('Location unknown')
  }
  switch (offer.geo_source) {
    case 'cadastre-id-v1':
    case 'street-number-v1': return tr('Reviewed building location')
    case 'reviewed-group-v1': return tr('Reviewed matching listing · approximate pin')
    case 'property-point-v1': return tr('Reviewed property page · approximate pin')
    default: return tr('Approximate portal pin')
  }
}

export function offerTerms(offer: AddressOffer, sale: boolean) {
  const rate = offer.price_per_sqm
  const exact = rate != null && Number.isFinite(rate) && rate > 0 && !offer.price_from &&
    offer.area_max_sqm == null && offer.price_usd == null && (offer.area_sqm ?? 0) > 0 && (offer.price_eur ?? 0) > 0
  return [
    exact ? '€' + rate.toLocaleString(regionalLocale.value, { maximumFractionDigits: 2 }) + tr(sale ? '/m²' : '/m²/mo') : '',
    tr(offer.vat === 'included' ? 'VAT included' : offer.vat === 'excluded' ? 'VAT excluded' : 'VAT unknown'),
    offer.floor != null ? tr('Floor ') + offer.floor : '',
  ].filter(Boolean).join(' · ')
}

// Use Sofia calendar dates so 23- and 25-hour days still count as one day.
// The card's limited history can omit earlier edits or include legacy snapshots.
export function askingChange(offer: AddressOffer, sale: boolean) {
  const period = offer.asking
  if (!period || offer.price_from || offer.price_usd != null || offer.area_max_sqm != null ||
    period.last_eur !== offer.price_eur || !Number.isFinite(period.first_eur) || period.first_eur <= 0 ||
    !Number.isFinite(period.last_eur) || period.last_eur <= 0) return
  const first = Date.parse(period.first_at)
  const last = Date.parse(period.last_at)
  if (!(last > first)) return
  const elapsed = (at: number) => (Date.parse(localDay(at)) - Date.parse(localDay(first))) / 86400000
  const firstCut = Date.parse(period.first_cut_at ?? '')
  const firstCutDays = period.cuts && firstCut > first && firstCut <= last
    ? elapsed(firstCut) : null
  const firstCents = Math.round(period.first_eur * 100)
  const delta = Math.round(period.last_eur * 100) - firstCents
  const change = 100 * Math.abs(delta) / firstCents
  const sign = delta < 0 ? '−' : '+'
  const percent = change < 0.1 ? '<' + (0.1).toLocaleString(regionalLocale.value)
    : sign + change.toLocaleString(regionalLocale.value, { maximumFractionDigits: 1 })
  return {
    first: rentLabel({ price_eur: period.first_eur }, sale),
    last: rentLabel({ price_eur: period.last_eur }, sale),
    net: delta === 0 ? tr('Unchanged') :
      sign + rentLabel({ price_eur: Math.abs(delta) / 100 }, sale) + ' (' + percent + '%)',
    days: elapsed(last),
    firstCutDays,
  }
}

// The collection clock belongs to the portal. A missed ad retains its older
// last-seen timestamp even while that portal continues publishing new scans.
export function offerObservation(offer: AddressOffer, market: Pick<MarketPage, 'clocks' | 'scan_status'>, sale: boolean, now: number) {
  const source = offer.source
  const clock = source && market.clocks[source]
  const status = source && market.scan_status[source]
  const seen = offer.scraped_at
  const lastSeen = seen && Number.isFinite(Date.parse(seen)) ? sofiaDate(seen) : null
  const missing = offer.lifecycle === 'active' && (offer.missing_count ?? 0) > 0
  const warning = status === 'failed' ? tr('Portal scan failed')
    : !clock || !Number.isFinite(Date.parse(clock)) ? tr('No completed scan')
    : portalOverdue(clock, sale, now) ? tr('Portal overdue') : ''
  return { lastSeen, missing, warning, clock: clock && Number.isFinite(Date.parse(clock)) ? clock : null }
}
