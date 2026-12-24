import { computed, ref } from 'vue'
import { bulgarian } from './locales/interface'

export type Language = 'bg' | 'en'
const preference = 'lonctus.language'
function initialLanguage(): Language {
  try {
    if (localStorage.getItem(preference) === 'en') return 'en'
  } catch { /* Storage may be disabled. */ }
  return 'bg'
}

export const lang = ref<Language>(initialLanguage())
export const regionalLocale = computed(() => lang.value === 'bg' ? 'bg-BG' : 'en-GB')

export function toggleLang() {
  lang.value = lang.value === 'bg' ? 'en' : 'bg'
  try {
    localStorage.setItem(preference, lang.value)
  } catch { /* Keep the selection for this session. */ }
}

// English source phrases double as keys. Keep unknown data labels intact.
export function tr(phrase: string): string {
  return lang.value === 'bg' && Object.hasOwn(bulgarian, phrase) ? bulgarian[phrase]! : phrase
}
