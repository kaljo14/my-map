<template>
  <header class="app-header">
    <div class="header-left" :class="{ 'has-overview': hasOverview }">
      <RouterLink v-if="hasOverview" class="logo" :to="businessSelector ? businessListings : { name: 'monitor' }"
        :aria-label="businessSelector ? tr('Commercial listings') : $t('workspace.overviewLink')">
        <AppLogo class="logo-img" />
        <span class="logo-text">Lonctus</span>
      </RouterLink>
      <div v-else class="logo">
        <AppLogo class="logo-img" />
        <span class="logo-text">Lonctus</span>
      </div>
    </div>

    <slot />
    <div class="header-right">
      <details v-if="businessSelector" ref="menu" class="business-menu" @keydown.esc="closeMenu">
        <summary class="selector-link active" :aria-label="tr('Business mode')">
          <span class="material-symbols-outlined" aria-hidden="true">storefront</span>
          <span>{{ tr('Business') }}</span>
          <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>
        </summary>
        <nav :aria-label="tr('Business mode')">
          <strong>{{ tr('Business mode') }}</strong>
          <RouterLink :to="businessListings">{{ tr('Commercial listings') }}</RouterLink>
          <RouterLink :to="{path: '/business/activity', query: {market: businessMarket}}">{{ tr('Activity') }}</RouterLink>
          <RouterLink :to="{path: '/business/sites', query: {market: businessMarket}}">{{ tr('Saved sites') }}</RouterLink>
          <RouterLink to="/business/shops">{{ tr('Find a shop') }}</RouterLink>
          <a v-if="!localGuest" href="/property-history/">{{ tr('Shop price history') }}</a>
          <a class="exit-mode" :href="modeHref"><span class="material-symbols-outlined" aria-hidden="true">logout</span>{{ tr('Exit business mode') }}</a>
        </nav>
      </details>
      <a v-else class="selector-link" :href="modeHref" :aria-label="tr('Business mode')"
        :title="tr('Explore commercial listings')">
        <span class="material-symbols-outlined" aria-hidden="true">storefront</span>
        <span>{{ tr('Business') }}</span>
      </a>
      <div class="account-actions">
        <button type="button" class="auth-btn map-help" @click="$emit('help')">{{ tr('Map help') }}</button>
        <a v-if="localGuest" href="http://127.0.0.1:8891/" target="_blank" rel="noopener">{{ tr('Inspector ↗') }}</a>
        <div v-if="localGuest">{{ tr('Local guest') }}</div>
        <div v-else class="auth-controls">
          <RouterLink v-if="!isSignedIn" to="/sign-in" class="auth-btn login">
            {{ $t('common.login') }}
          </RouterLink>
          <UserButton v-else />
        </div>
      </div>
      <LanguageSwitcher />
    </div>
  </header>
</template>

<script setup lang="ts">
import LanguageSwitcher from '../LanguageSwitcher.vue'
import AppLogo from '../ui/AppLogo.vue'
import { tr } from '@/language'
import { UserButton, useAuth } from '@clerk/vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { businessSelector } from '@/businessSelector'
import { commercialKind } from '@/composables/commercialListings'
import { field } from '@/api/monitorLink'

defineEmits<{ help: [] }>()
const { isSignedIn } = useAuth()
const route = useRoute()
const router = useRouter()
const hasOverview = router.hasRoute('monitor')
const menu = ref<HTMLDetailsElement>()
function closeMenu() {
  if (menu.value) menu.value.open = false
}
function outsideMenu(event: Event) {
  if (!menu.value?.contains(event.target as Node)) closeMenu()
}
onMounted(() => document.addEventListener('pointerdown', outsideMenu))
onUnmounted(() => document.removeEventListener('pointerdown', outsideMenu))
const businessMarket = computed(() => route.query.market === 'sale' ? 'sale' : 'rent')
const businessListings = computed(() => {
  const { district, type, max, min, max_area, source } = route.query
  return { path: '/business/listings', query: { market: businessMarket.value, district, type, max, min, max_area, source } }
})
// Switching workspaces reloads the map so no overlays, pending requests or
// listing caches from the previous workspace are retained. Keep the camera.
const modeHref = computed(() => {
  const q = route.query
  const camera = q.region === 'oblast' ? {} : { lat:q.lat, lng:q.lng, zoom:q.zoom }
  const type = commercialKind(field(q,'type'))
  return router.resolve({path:businessSelector ? '/map' : '/business', query: {
    ...camera, base:q.base,
    ...(!businessSelector && {
      panel:'listings', district:q.district, type:type||undefined,
      market: type && q.market==='sale' ? 'sale' : 'rent',
    }),
  }}).href
})
const localGuest = import.meta.env.VITE_LOCAL_GUEST === true
</script>

<style scoped>
.app-header {
  height: 54px;
  background: #08090c;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  color: #f5f0e8;
  box-shadow: 0 1px 5px #0002;
  z-index: 2100;
  position: relative;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.logo {
  display: flex;
  align-items: center;
  border-radius: 8px;
  text-decoration: none;
}

a.logo { min-height: 44px; }
a.logo:hover .logo-text { color: #ffbc98; }
a.logo:focus-visible { outline: 2px solid #ffbc98; outline-offset: 3px; }

.logo-img {
  height: 34px;
  width: auto;
  display: block;
  filter: drop-shadow(
    0 0 1px rgba(255, 255, 255, 0.4)
  ); /* makes the logo appear slightly thicker */
}

.logo-text {
  font-family: 'Syne', sans-serif;
  font-weight: 700;
  font-size: 1.5rem;
  letter-spacing: -0.01em;
  color: #f5f0e8;
  margin-left: 12px;
}

.app-title {
  font-size: 1.25rem;
  font-weight: 700;
  color: #f5f0e8;
  letter-spacing: -0.5px;
  margin: 0;
}

.header-right, .account-actions {
  gap: 10px;
  display: flex;
  align-items: center;
}

.selector-link {
  display:inline-flex; align-items:center; justify-content:center; gap:7px;
  min-height:36px; padding:0 12px; border-radius:9px; white-space:nowrap;
  border:1px solid #ffffff24; background:#1b1d22; color:#f5f0e8;
  text-decoration:none; font-size:13px; font-weight:600;
}
.selector-link:hover, .selector-link.active { color:#ffbc98; background:#30221f; border-color:#915944; }
.selector-link:focus-visible { outline:2px solid #ffbc98; outline-offset:2px; }
.selector-link .material-symbols-outlined { font-size:19px; line-height:1; }
@media (max-width: 1150px) {
  .account-actions a, .account-actions > div:not(.auth-controls) { display:none; }
}
@media (max-width: 950px) {
  .app-header .map-help { display:none; }
}
.business-menu { position:relative; }
.business-menu summary { cursor:pointer; list-style:none; }
.business-menu summary::-webkit-details-marker { display:none; }
.business-menu nav {
  position:absolute; top:calc(100% + 8px); right:0; width:224px;
  padding:8px; border:1px solid #ffffff20; border-radius:12px;
  background:#18191d; box-shadow:0 12px 30px #0005;
}
.business-menu strong { display:block; font-size:12px; color:#ffbc98; padding:8px 10px; }
.business-menu nav a {
  display:flex; align-items:center; gap:7px; color:#f5f0e8;
  text-decoration:none; padding:10px; border-radius:6px; min-height:44px;
}
.business-menu a:hover { background:#ffffff10; }
.business-menu nav .exit-mode { color:#ffbc98; border-top:1px solid #ffffff24; }
.auth-controls {
  display: flex;
  align-items: center;
}

.auth-btn {
  padding: 8px 16px;
  border-radius: 6px;
  font-weight: 600;
  font-size: 0.875rem;
  cursor: pointer;
  border: none;
  transition: all 0.2s;
}

.map-help {
  color: inherit;
  background: transparent;
  padding-inline: 8px;
}
.map-help:hover { background: #292b30; }

.auth-btn.login {
  background: #d97757;
  color: #f5f0e8;
  box-shadow: 0 2px 8px rgba(217, 119, 87, 0.3);
}

.auth-btn.login:hover {
  background: #c86843;
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(217, 119, 87, 0.4);
}
@media (max-width: 767px), (pointer: coarse) {
  .app-header {
    position: absolute;
    inset: 0 0 auto;
    height: auto;
    gap: 8px;
    padding: 10px;
    border: 0;
    background: transparent;
    box-shadow: none;
    pointer-events: none;
  }
  .header-right { pointer-events: auto; gap: 6px; }
  .selector-link { min-height:44px; min-width:44px; padding:0 6px; border-radius:12px; gap:2px; }
  .selector-link { font-size:12px; }
  .account-actions, .header-left:not(.has-overview), .logo-text { display: none; }
  a.logo {
    width: 44px;
    justify-content: center;
    background: #1c1e23;
    border: 1px solid #ffffff1a;
    border-radius: 12px;
    pointer-events: auto;
  }
  .logo-img { width: 28px; height: 28px; object-fit: contain; }
}
</style>
