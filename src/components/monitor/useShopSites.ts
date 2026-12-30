import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { accountId } from '@/services/auth'
import { validSite, visiblePin, type ShopSite } from './shopSite'

export function useShopSites() {
  const account = computed(() => accountId.value || (import.meta.env?.VITE_LOCAL_GUEST === true ? 'local-guest' : ''))
  const storage = computed(() => account.value && 'lonctus.shop-pins.v1.' + account.value)
  const sites = shallowRef<ShopSite[]>([])
  const failed = ref(false)

  function read() {
    try {
      const current = storage.value ? JSON.parse(localStorage.getItem(storage.value) ?? '[]') : []
      if (!Array.isArray(current) || !current.every(validSite)) throw Error('Invalid saved sites')
      sites.value = current.filter(visiblePin)
      failed.value = false
      return current as ShopSite[]
    } catch {
      sites.value = []
      failed.value = true
    }
  }
  watch(storage, read, { immediate: true, flush: 'sync' })
  function sync(e: StorageEvent) {
    if (e.key === storage.value || e.key === null) read()
  }
  window.addEventListener('storage', sync)
  onScopeDispose(() => window.removeEventListener('storage', sync))

  function changeSite(id: string, site?: ShopSite) {
    if (!storage.value || (site && (id !== site.id || !validSite(site) || !visiblePin(site)))) {
      failed.value = true
      return
    }
    // Write against the full stored list so hidden pins survive edits.
    const stored = read()
    if (!stored) return
    if (stored.some(s => s.id === id && !visiblePin(s))) {
      failed.value = true
      return
    }
    const next = stored.filter(s => s.id !== id)
    if (site) next.unshift(site)
    try {
      localStorage.setItem(storage.value, JSON.stringify(next))
      sites.value = next.filter(visiblePin)
      failed.value = false
    } catch {
      failed.value = true
    }
  }
  return { sites, siteSaveFailed: failed, changeSite }
}
