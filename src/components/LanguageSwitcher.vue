<script setup lang="ts">
import { lang, toggleLang } from '@/language'
</script>

<template>
  <button type="button" class="lang-btn" @click="toggleLang"
    :title="lang === 'bg' ? 'Switch to English' : 'Превключи на български'"
    :aria-label="lang === 'bg' ? 'Switch to English' : 'Превключи на български'">
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">
      <circle cx="12" cy="12" r="9.5" />
      <ellipse cx="12" cy="12" rx="4" ry="9.5" />
      <path d="M2.5 12h19" />
    </svg>
    <span class="lang-code">{{ lang === 'bg' ? 'EN' : 'БГ' }}</span>
  </button>
</template>

<style scoped>
.lang-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  min-width: 64px;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 7px;
  border: 1px solid rgba(245, 240, 232, 0.12);
  background: #1c1e23;
  color: #f5f0e8;
  font-size: 0.75rem;
  font-weight: 650;
  cursor: pointer;
  transition: color 0.2s, background 0.2s, border-color 0.2s;
  white-space: nowrap;
}

.lang-btn:hover {
  background: #292b30;
  color: #ffbc98;
  border-color: rgba(245, 240, 232, 0.2);
}

.lang-code {
  text-transform: uppercase;
}

.lang-btn:focus-visible {
  outline: 2px solid #ffbc98;
  outline-offset: 3px;
}

@media (max-width: 900px), (pointer: coarse) {
  .lang-btn { min-height: 44px; min-width: 44px; padding: 0 8px; }
  .lang-btn svg { display: none; }
}
</style>
