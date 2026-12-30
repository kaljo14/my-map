import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'

test('the public site guide explains every panel in both languages and renders without a user session', async (t) => {
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    configFile: false,
    plugins: [vue()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) },
    },
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { default: Guide } = await vite.ssrLoadModule(
    '/src/components/features/BusinessSiteGuide.vue',
  )
  const { lang } = await vite.ssrLoadModule('/src/language.ts')
  const { siteGuideTopics } = await vite.ssrLoadModule(
    '/src/composables/siteGuide.ts',
  )
  const ids = [
    'overview',
    'profile',
    'rent',
    'break-even',
    'hours',
    'visits',
    'routes',
    'notices',
    'expansion',
    'streets',
    'report',
    'benchmark',
  ]
  for (const language of ['en', 'bg']) {
    lang.value = language
    const html = await renderToString(createSSRApp(Guide))
    assert.ok(html.includes('href="/business/sites"'))
    assert.ok(html.includes('id="site-selection"'))
    assert.equal(html.match(/<details\b/g)?.length, ids.length)
    assert.equal(html.match(/type="range"/g)?.length, 2)
    assert.match(html, language === 'bg' ? /260\s*€/u : /€260/)
    assert.match(html, language === 'bg' ? /1840\s*€/u : /€1,840/)
    const topics = siteGuideTopics(language)
    assert.deepEqual(
      topics.map((topic) => topic.id),
      ids,
    )
    for (const topic of topics) {
      assert.ok(html.includes('id="site-' + topic.id + '"'))
      for (const text of [
        topic.use,
        topic.method,
        topic.example,
        topic.title,
        topic.where,
      ]) {
        assert.match(text, language === 'bg' ? /[а-я]/iu : /[a-z]/i)
        assert.ok(html.includes(text.replaceAll('&', '&amp;')))
      }
    }
  }
})
