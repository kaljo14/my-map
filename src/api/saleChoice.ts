import type { AddressOffer } from './adresLocations'
import { fetchMarketPage, key } from './monitor'
import { businessSelector } from '@/businessSelector'
import { isCommercialOffer } from '@/composables/commercialListings'

// A private bookmark is separate from the shared cadastral resolution.
export function saleChoiceKey(account: string, offer: AddressOffer) {
  return 'lonctus.building.v1.sale.' + encodeURIComponent(account) + '.' + key(offer)
}

export function saleChoice(offer: AddressOffer, raw: string | null) {
  const match = offer.resolution
  if (!raw || !match?.version || !match.fingerprint || match.status === 'land' || offer.lifecycle !== 'active') return
  try {
    const saved = JSON.parse(raw)
    if (saved?.version === match.version && saved.fingerprint === match.fingerprint &&
        typeof saved.id === 'string' && /^\d+(\.\d+){3}$/.test(saved.id)) return saved.id as string
  } catch {
    // Let the owner replace or remove a malformed entry explicitly.
  }
}

export async function saleReviewDetail(offer: AddressOffer, signal: AbortSignal) {
  if (businessSelector && !isCommercialOffer(offer)) return
  const params = new URLSearchParams({
    cadastre: '1', offer_source: offer.source ?? 'address', offer: String(offer.offer_id),
  })
  const page = await fetchMarketPage(true, 'detail', params, signal)
  const ad = page.offers.find(o => key(o) === key(offer))
  if (!ad?.resolution?.version || !ad.resolution.fingerprint || ad.lifecycle !== 'active') return
  if (businessSelector && !isCommercialOffer(ad, offer.property_type)) return
  return ad
}
