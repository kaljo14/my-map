import type { AddressOffer } from './adresLocations'
import { key } from './monitor'

// A private bookmark is separate from the shared cadastral resolution.
export function saleChoiceKey(account: string, offer: AddressOffer) {
  return 'lonctus.building.v1.sale.' + encodeURIComponent(account) + '.' + key(offer)
}

export function saleChoice(offer: AddressOffer, raw: string | null) {
  const match = offer.resolution
  if (!raw || !match || match.status === 'land' || offer.lifecycle !== 'active') return
  const saved = JSON.parse(raw)
  if (saved?.version === match.version && saved.fingerprint === match.fingerprint &&
      typeof saved.id === 'string' && /^\d+(\.\d+){3}$/.test(saved.id)) return saved.id as string
}
