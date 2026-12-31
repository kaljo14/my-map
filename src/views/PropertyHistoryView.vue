<script setup lang="ts">
import { onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { loadShopHistory } from '@/api/shopHistory'
import MapLoader from '@/components/ui/MapLoader.vue'
import { lang, toggleLang, tr } from '@/language'
import { accountId, isAuthenticated, isLoaded } from '@/services/auth'

const router = useRouter()
const frame = shallowRef<HTMLIFrameElement>()
const page = shallowRef('')
const failure = ref(false)
const attempt = ref(0)

watch([isLoaded, isAuthenticated, accountId, attempt], async ([loaded, signedIn], _, onCleanup) => {
  page.value = ''
  failure.value = false
  if (!loaded) return
  if (!signedIn) {
    await router.replace({ name: 'sign-in', query: { returnTo: '/property-history/' } })
    return
  }
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  try {
    const html = await loadShopHistory(lang.value, controller.signal)
    if (!controller.signal.aborted) page.value = html
  } catch {
    if (!controller.signal.aborted) failure.value = true
  }
}, { immediate: true })

// Mirror only language changes from the current sandbox. No credentials or listings cross this channel.
function onMessage(event: MessageEvent) {
  if (!frame.value || event.source !== frame.value.contentWindow || event.origin !== 'null') return
  if (event.data?.type !== 'lonctus:history:language') return
  const next = event.data.language
  if ((next === 'bg' || next === 'en') && next !== lang.value) toggleLang()
}
const previousTitle = document.title
watch(lang, () => { document.title = tr('Shop price history') + ' · Lonctus' }, { immediate: true })
onMounted(() => window.addEventListener('message', onMessage))
onUnmounted(() => {
  window.removeEventListener('message', onMessage)
  document.title = previousTitle
})
</script>

<template>
  <iframe v-if="page && isAuthenticated" ref="frame" class="shop-history"
    :title="tr('Shop price history')" :srcdoc="page" referrerpolicy="no-referrer"
    sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />
  <main v-else-if="failure" class="map-loader map-loader--screen" role="alert">
    <p class="map-loader__label">{{ tr('Could not load shop prices.') }}</p>
    <button type="button" @click="attempt++">{{ $t('loading.retry') }}</button>
    <a href="/business">{{ tr('Return to the business map') }}</a>
  </main>
  <MapLoader v-else variant="screen" label="Loading shop price history…" />
</template>

<style scoped>
.shop-history {
  display: block;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  background: #131111;
  border: 0;
}
.map-loader a { color: #ffba97; font-size: 14px; }
</style>
