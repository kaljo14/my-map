import { computed, reactive, ref } from 'vue'
import { businessPath, businessSelector } from '@/businessSelector'
import type { Portal } from '@/api/adresLocations'
import { minMapSample } from '@/components/monitor/neighborhoodAnalytics'

export const priceKinds = businessSelector ? ['Shop', 'Office'] : [
  '', 'Studio', '1-bedroom apartment', '2-bedroom apartment', '3-bedroom apartment',
  'Large apartment', 'Houses', 'Shop', 'Office',
]
export const priceTerms = ['unknown', 'included', 'excluded']
const selectedKind = ref(priceKinds[0]!)
export const askingPrices = reactive({
  visible: false,
  sale: true,
  // Keep the request, district popup and outgoing links in the same scope,
  // even when a legacy map link restores an empty or residential kind.
  kind: computed({
    get: () => selectedKind.value,
    set: (kind: string) => { selectedKind.value = priceKinds.includes(kind) ? kind : priceKinds[0]! },
  }),
  vat: 'unknown',
  metric: 'median' as 'median' | 'count',
  focused: 0,
})

export function readAskingPrices(market: string, kind: string, vat: string, metric: string) {
  askingPrices.sale = market !== 'rent'
  askingPrices.kind = kind
  askingPrices.vat = priceTerms.includes(vat) ? vat : 'unknown'
  askingPrices.metric = metric === 'count' ? 'count' : 'median'
}

export type PriceDistrict = {
  name: string
  count: number
  n: number
  unpinned: number
  low: number | null
  median: number | null
  high: number | null
  oldest: string
  latest: string
  portals: Portal[]
  members: string[]
}
export type PriceSnapshot = {
  version: string
  districts: PriceDistrict[]
  portals: { source: Portal; observed: string | null; state: 'current' | 'overdue' | 'unscheduled' | 'unavailable' }[]
}

export function priceSnapshot(payload: PriceSnapshot): PriceSnapshot {
  if (!payload?.version || !Array.isArray(payload.portals) || !Array.isArray(payload.districts))
    throw Error('Missing asking map coverage')
  const ready = new Set(payload.portals.filter(p => p.state === 'current').map(p => p.source))
  const districts = payload.districts.map(row => {
    if (!row.name || !Number.isInteger(row.n) || row.n < 1 || !Number.isInteger(row.unpinned) || row.unpinned < 0 || row.unpinned > row.n ||
      !Array.isArray(row.members) || row.n !== row.members.length || !row.portals?.length ||
      row.portals.some(p => !ready.has(p)) || new Set(row.members).size !== row.n ||
      !Number.isFinite(Date.parse(row.oldest)) || !Number.isFinite(Date.parse(row.latest)))
      throw Error('Incomplete asking map sample')
    // Treat small or malformed samples consistently on map, card and list.
    const priced = row.n >= minMapSample && [row.low, row.median, row.high].every(n => Number.isFinite(n) && Number(n) > 0)
      && row.low! <= row.median! && row.median! <= row.high!
    return { ...row, count: row.n, ...(!priced ? { low: null, median: null, high: null } : {}) }
  })
  return { ...payload, districts }
}

export function offerHref(name: string, member: string) {
  const { sale, kind, vat } = askingPrices
  const p = new URLSearchParams({ district: name, vat, offer: member, market: sale ? 'sale' : 'rent' })
  if (kind) p.set('type', kind)
  return (businessSelector ? businessPath('inventory') : '/monitor/inventory') + '?' + p
}
