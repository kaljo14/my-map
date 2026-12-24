import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import { lang } from './language'
import en from './locales/en.json'
import bg from './locales/bg.json'

const i18n = createI18n({
    legacy: false, // Use Composition API mode
    globalInjection: true, // Enable $t in templates
    locale: lang.value,
    fallbackLocale: 'en', // set fallback locale
    messages: {
        en,
        bg
    }
})

watch(lang, language => {
  i18n.global.locale.value = language
  document.documentElement.lang = language
  document.title = language === 'bg' ? 'Lonctus · Бизнес имоти под наем в София' : 'Lonctus · Commercial rentals in Sofia'
  document.querySelector('meta[name="description"]')?.setAttribute('content', language === 'bg'
    ? 'Сравнете бизнес имоти под наем в София. Разгледайте картата, филтрирайте по бюджет и площ и проследете наемите.'
    : 'Compare commercial rentals in Sofia. Explore the map, filter by budget and size, and track asking rents.')
  const startup = document.getElementById('startup-status')
  if (startup) startup.textContent = i18n.global.t('loading.app')
}, { immediate: true, flush: 'sync' })

export default i18n
