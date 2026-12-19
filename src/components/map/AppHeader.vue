<template>
  <header class="app-header">
    <div class="header-left">
      <div class="logo">
        <img src="/log.png" alt="Lonctus" class="logo-img" />
        <span class="logo-text">Lonctus</span>
      </div>
    </div>

    <slot />
    <div class="header-right">
      <button type="button" class="auth-btn map-help" @click="$emit('help')">Map help</button>
      <RouterLink v-if="$router.resolve('/monitor').matched.length" to="/monitor">Overview</RouterLink>
      <div v-if="localGuest">Local guest</div>
      <div v-else class="auth-controls">
        <RouterLink v-if="!isSignedIn" to="/sign-in" class="auth-btn login">
          {{ $t('common.login') }}
        </RouterLink>
        <UserButton v-else />
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import { UserButton, useAuth } from '@clerk/vue'

defineEmits<{ help: [] }>()
const { isSignedIn } = useAuth()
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
}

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

.header-right {
  gap: 10px;
  display: flex;
  align-items: center;
}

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
  .app-header { position: absolute; inset: 0 0 auto; height: 0; border: 0; }
  .header-left, .header-right { display: none; }
}
</style>
