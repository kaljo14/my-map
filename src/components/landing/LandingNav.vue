<template>
  <nav @keydown.esc="menuOpen = false" class="nav" :class="{ scrolled }">
    <div class="nav-inner">
      <span class="logo">
        <img src="/log.png" :alt="tr('Lonctus logo')" class="logo-img" />
        <span class="logo-name">Lonctus</span>
      </span>
      <div class="nav-links">
        <button class="menu-toggle" :aria-label="lang === 'en' ? 'Menu' : 'Меню'"
          aria-controls="landing-links" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path :d="menuOpen ? 'M5 5l14 14M5 19L19 5' : 'M3 5h18M3 12h18M3 19h18'" />
          </svg>
        </button>
        <div id="landing-links" :class="{ expanded: menuOpen }" @click="menuOpen = false">
          <a href="#features">{{ t.nav.features }}</a>
          <a href="#how-it-works">{{ t.nav.howItWorks }}</a>
          <RouterLink to="/features" class="nav-link-all">{{
            lang === 'en' ? 'All Features' : 'Всички функции'
          }}</RouterLink>
        </div>
        <button class="lang-toggle" :aria-label="lang === 'bg' ? 'Switch to English' : 'Превключи на български'" @click="$emit('toggleLang')">
          {{ lang === 'en' ? 'БГ' : 'EN' }}
        </button>
        <RouterLink to="/monitor" class="nav-cta">{{ t.nav.cta }}</RouterLink>
      </div>
    </div>
  </nav>
</template>

<script setup lang="ts">
import { tr } from '@/language'
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { LandingTranslations } from '@/composables/useLandingTranslations'

const menuOpen = ref(false)

defineProps<{
  scrolled: boolean
  lang: string
  t: LandingTranslations
}>()

defineEmits<{
  toggleLang: []
}>()
</script>

<style scoped>
.nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 100;
  padding: 0 32px;
  height: 80px;
  display: flex;
  align-items: center;
  transition:
    background 0.3s,
    border-color 0.3s,
    backdrop-filter 0.3s;
}
.nav.scrolled {
  background: rgba(8, 9, 12, 0.85);
  backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--border);
}
.nav-inner {
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.logo {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  cursor: default;
}
.logo-img {
  height: 64px;
  width: auto;
  filter: drop-shadow(0 0 6px rgba(217, 119, 87, 0.3));
}
.logo-name {
  font-family: 'Syne', sans-serif;
  font-weight: 700;
  font-size: 1.2rem;
  letter-spacing: -0.01em;
  color: var(--text);
}
.nav-links {
  display: flex;
  align-items: center;
  gap: 32px;
}
.nav-links a {
  text-decoration: none;
  color: var(--text-2);
  font-size: 0.875rem;
  font-weight: 400;
  letter-spacing: 0.01em;
  transition: color 0.2s;
}
.nav-links a:hover {
  color: var(--text);
}
.lang-toggle {
  background: none;
  border: 1px solid var(--border2);
  color: var(--text-2);
  font-family: 'DM Sans', sans-serif;
  font-size: 0.8rem;
  font-weight: 500;
  letter-spacing: 0.08em;
  padding: 5px 12px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}
.lang-toggle:hover {
  border-color: var(--orange);
  color: var(--orange);
}
.nav-cta {
  background: var(--orange) !important;
  color: #08090c !important;
  font-weight: 600 !important;
  font-size: 0.8rem !important;
  letter-spacing: 0.04em;
  padding: 8px 18px;
  border-radius: 4px;
  transition:
    opacity 0.2s,
    transform 0.15s !important;
}
.nav-cta:hover {
  opacity: 0.9;
  transform: translateY(-1px);
}

.menu-toggle { display: none; }
#landing-links { display: contents; }
@media (max-width: 900px) {
  .nav { padding: 0 14px; height: 66px; background: #08090cef; }
  .nav-links { gap: 8px; }
  .menu-toggle { display: grid; place-items: center; padding: 0; width: 44px; height: 44px; background: transparent; color: var(--text); }
  #landing-links { display: none; }
  #landing-links.expanded {
    display: grid;
    position: absolute;
    inset: 100% 0 auto;
    background: #101115;
    padding: 8px 18px;
    box-shadow: 0 12px 20px #0003;
  }
  #landing-links a { display: flex; align-items: center; min-height: 48px; }
  .nav-cta, .lang-toggle { min-height: 44px; display: inline-flex; align-items: center; padding: 0 12px; }
  .logo { gap: 5px; }
  .logo-img { height: 42px; }
  .logo-name { font-size: 1rem; }
}
@media (max-width: 405px) {
  .logo-name { display: none; }
}
</style>
