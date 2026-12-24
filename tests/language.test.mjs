import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)

test('Bulgarian is the default and language changes persist across visits', async () => {
  const values = new Map()
  globalThis.localStorage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
  }
  const { lang, tr, toggleLang } = await import('../src/language.ts')
  const { rentLabel, areaLabel, category } = await import('../src/api/adresLocations.ts')
  const { useLandingTranslations } = await import('../src/composables/useLandingTranslations.ts')
  const { useFeaturesTranslations } = await import('../src/composables/useFeaturesTranslations.ts')
  const landing = useLandingTranslations()
  const features = useFeaturesTranslations()
  assert.equal(lang.value, 'bg')
  assert.equal(tr('Overview'), 'Преглед')
  assert.equal(tr(category({ property_type: 'Магазин' })), 'Магазин')
  assert.equal(areaLabel({ area_sqm: 100 }), '100 м²')
  assert.equal(rentLabel({ price_eur: 600 }), '€600/мес.')
  assert.match(landing.t.value.nav.cta, /[а-я]/i)
  features.toggleLang()
  assert.equal(landing.t.value.nav.cta, 'Open overview')
  assert.equal(tr('Overview'), 'Overview')
  assert.equal(rentLabel({ price_eur: 600 }), '€600/mo')
  assert.equal(values.get('lonctus.language'), 'en')
  toggleLang()
  assert.equal(values.get('lonctus.language'), 'bg')
  assert.equal(tr('Unrecognized listing title'), 'Unrecognized listing title')
})
