<script setup lang="ts">
import { computed, watch } from 'vue'
import { useAuth, useUser } from '@clerk/vue'
import auth from './services/auth'
import MapLoader from './components/ui/MapLoader.vue'
import router, { initialRouteFailed, pendingRoute } from './router'

const routeLoading = computed(() => {
  const current = router.currentRoute.value
  return !current.matched.length || (pendingRoute.value && pendingRoute.value.name !== current.name)
})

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
  <div class="app-route" :inert="!!routeLoading">
    <RouterView />
  </div>
  <div v-if="initialRouteFailed" class="map-loader map-loader--screen" role="alert">
    <p class="map-loader__label">{{ $t('loading.openFailed') }}</p>
    <button type="button" @click="reload">{{ $t('loading.retry') }}</button>
  </div>
  <MapLoader v-else-if="routeLoading" variant="screen"
    :label="$t(pendingRoute?.name === 'map' ? 'loading.map' : 'loading.app')" />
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
