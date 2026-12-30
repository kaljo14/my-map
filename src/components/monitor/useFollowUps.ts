import { businessSelector } from '@/businessSelector'
import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { accountId } from '@/services/auth'
import { category, type AddressOffer, type Portal } from '@/api/adresLocations'
import { key } from '@/api/monitor'
import { portals, type PropertyMarket } from '@/api/monitorLink'
import { validRange } from '@/api/analytics'

export const actions = [
  { value: 'call', label: 'Call about listing' },
  { value: 'check', label: 'Verify details' },
  { value: 'visit', label: 'Visit property' },
] as const
export type FollowUpAction = typeof actions[number]['value']
export interface FollowUp {
  id: string
  source: Portal
  type: string
  district: string
  action: FollowUpAction
  due: string
}

function valid(item: FollowUp) {
  return item && portals.includes(item.source) && typeof item.id === 'string' &&
    item.id.startsWith(item.source + ':') && /^[1-9]\d{0,18}$/.test(item.id.slice(item.source.length + 1)) &&
    typeof item.type === 'string' && typeof item.district === 'string' &&
    actions.some(a => a.value === item.action) && typeof item.due === 'string' &&
    validRange({ start: item.due, end: item.due })
}

// Keep tasks out of watch queries, shared links and the alert checkpoint.
// One next action per source listing survives changing search filters or withdrawal.
export function useFollowUps(market: Ref<PropertyMarket>) {
  // Keep the original boolean keys for existing city follow-ups.
  const storageKey = computed(() => 'lonctus.follow-ups.v1.' + JSON.stringify([
    accountId.value, ...(businessSelector ? ['business'] : []), market.value === 'houses' ? 'houses' : market.value === 'sale',
  ]))
  const items = shallowRef<FollowUp[]>([])
  const failed = ref(false)
  const queue = computed(() => [...items.value].sort((a, b) => a.due.localeCompare(b.due)))
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey.value) ?? '[]')
      if (!Array.isArray(saved) || !saved.every(valid)) throw Error('Invalid follow-ups')
      items.value = saved
      failed.value = false
    } catch {
      items.value = []
      failed.value = true
    }
  }
  watch(storageKey, read, { immediate: true, flush: 'sync' })
  function sync(event: StorageEvent) {
    if (event.key === null || event.key === storageKey.value) read()
  }
  window.addEventListener('storage', sync)
  onScopeDispose(() => window.removeEventListener('storage', sync))

  function write(next: FollowUp[]) {
    try {
      localStorage.setItem(storageKey.value, JSON.stringify(next))
      items.value = next
      failed.value = false
    } catch {
      failed.value = true
    }
  }
  function schedule(offer: AddressOffer, action: FollowUpAction, due: string) {
    if (!offer.source) return
    const item = { id: key(offer), source: offer.source, type: category(offer),
      district: offer.neighborhood ?? '', action, due }
    if (valid(item)) write([...items.value.filter(t => t.id !== item.id), item])
  }
  function finish(id: string) {
    write(items.value.filter(t => t.id !== id))
  }
  return { queue, failed, schedule, finish }
}
