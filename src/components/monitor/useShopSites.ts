import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { accountId } from '@/services/auth'
import { validSite, type ShopSite } from './shopSite'

export function useShopSites() {
  const account = computed(() => accountId.value || (import.meta.env?.VITE_LOCAL_GUEST === true ? 'local-guest' : ''))
  const storage = computed(() => account.value && 'lonctus.shop-pins.v1.' + account.value)
  const sites = shallowRef<ShopSite[]>([])
  const failed = ref(false)

  function read() {
    try {
      const current = storage.value ? JSON.parse(localStorage.getItem(storage.value) ?? '[]') : []
      if (!Array.isArray(current) || !current.every(validSite)) throw Error('Invalid saved sites')
      sites.value = current
      failed.value = false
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
    if (!storage.value || (site && (id !== site.id || !validSite(site)))) {
      failed.value = true
      return
    }
    read()
    if (failed.value) return
    const next = sites.value.filter(s => s.id !== id)
    if (site) next.unshift(site)
    try {
      localStorage.setItem(storage.value, JSON.stringify(next))
      sites.value = next
      failed.value = false
    } catch {
      failed.value = true
    }
  }
  return { sites, siteSaveFailed: failed, changeSite }
}
