import { lang } from './language'
import { bgBG, enUS } from '@clerk/localizations'
import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './style.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import { clerkPlugin, updateClerkOptions } from '@clerk/vue'
import i18n from './i18n'

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (!PUBLISHABLE_KEY) {
  const status = document.getElementById('startup-status')
  if (status) status.textContent = lang.value === 'bg' ? 'Lonctus не може да стартира.' : 'Lonctus could not start.'
  throw new Error('Add VITE_CLERK_PUBLISHABLE_KEY to .env')
}

const app = createApp(App)

app.use(createPinia())
app.use(router)
app.use(i18n)
const localization = () => lang.value === 'bg' ? bgBG : enUS
app.use(clerkPlugin, { localization: localization(), publishableKey: PUBLISHABLE_KEY, signInUrl: '/sign-in' })

watch(lang, () => {
  if (window.Clerk) updateClerkOptions({ localization: localization() })
})

app.mount('#app')

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(error => {
    console.warn('Could not register the Lonctus service worker', error)
  })
}
