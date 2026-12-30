<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useAuth, useUser } from '@clerk/vue'
import auth from './services/auth'
import { useI18n } from 'vue-i18n'
import { mapSettledKey } from './screenLoader'
import router, { initialRouteFailed, pendingRoute } from './router'

const mapSettled = ref(false)
provide(mapSettledKey, mapSettled)

const routeLoading = computed(() => {
  const current = router.currentRoute.value
  return !current.matched.length || ((current.name === 'map' || current.name === 'business') && !mapSettled.value)
    || (!!pendingRoute.value && pendingRoute.value.name !== current.name)
})

// Keep the original DOM node and its animation timeline across Vue mount and map setup.
const screen = document.getElementById('screen-loader')
const status = document.getElementById('startup-status')
const { t } = useI18n()
watch([routeLoading, initialRouteFailed], ([loading, failed]) => {
  const visible = loading && !failed
  if (visible && status) {
    const target = pendingRoute.value ?? router.currentRoute.value
    status.textContent = t(target.name === 'map' || target.name === 'business' ? 'loading.map' : 'loading.app')
  }
  screen?.classList.toggle('is-hidden', !visible)
  screen?.setAttribute('aria-hidden', String(!visible))
}, { immediate: true })

function reload() {
  window.location.reload()
}

const { isLoaded, isSignedIn } = useAuth()
const { user } = useUser()

watch([isLoaded, isSignedIn, user], ([loaded, signedIn, u]) => {
  auth.syncAuthState(signedIn ?? false, u, loaded ?? false)
}, { immediate: true })
</script>

<template>
  <div class="app-route" :inert="routeLoading">
    <RouterView />
  </div>
  <div v-if="initialRouteFailed" class="map-loader map-loader--screen" role="alert">
    <p class="map-loader__label">{{ $t('loading.openFailed') }}</p>
    <button type="button" @click="reload">{{ $t('loading.retry') }}</button>
  </div>
</template>

<style>
.app-route { display: contents; }

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Oxygen',
    'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue',
    sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
</style>
