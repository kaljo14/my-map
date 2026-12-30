import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import { lang } from './language'
import { businessSelector } from './businessSelector'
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
  const bg = language === 'bg'
  document.title = businessSelector
    ? (bg ? 'Lonctus · Бизнес имоти в София' : 'Lonctus · Commercial properties in Sofia')
    : (bg ? 'Lonctus · Имоти в София и областта' : 'Lonctus · Properties in and around Sofia')
  const description = businessSelector
    ? (bg ? 'Сравнете бизнес имоти под наем и за продажба в София по локация, бюджет и площ.'
      : 'Compare commercial properties for rent and sale in Sofia by location, budget and floor area.')
    : (bg ? 'Разгледайте имоти в София и областта на картата и следете новите обяви.'
      : 'Explore properties in and around Sofia on the map and track new listings.')
  document.querySelector('meta[name="description"]')?.setAttribute('content', description)
  const startup = document.getElementById('startup-status')
  if (startup) startup.textContent = i18n.global.t('loading.app')
}, { immediate: true, flush: 'sync' })

export default i18n
