// Optional real-browser test. Pass a directory containing a local Playwright
// installation and run with Chrome installed. Uses no project or portal data.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const { chromium } = createRequire(resolve(process.argv[2] ?? root, 'package.json'))('playwright')
const fixture = `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body { background:#111827; color:#f8fafc; font:16px/1.45 system-ui; margin:0; }
#app { max-width:380px; margin:16px; }
</style>
<div id="app"></div>
<script type="module">
import { createApp, h } from 'vue'
import Evidence from '/src/components/monitor/OfferEvidence.vue'
import { lang } from '/src/language.ts'
const query = new URLSearchParams(location.search)
lang.value = query.get('language')
const checked = '2026-12-30T09:00:00Z'
const subject = {
  source:'imot', offer_id:1, property_type:'Магазин', lifecycle:'active', missing_count:0,
  neighborhood:'Център', lat:null, lng:null, scraped_at:checked, vat:'unknown', price_eur:1200,
  area_sqm:75, street_clue:{source:'imot_url',kind:'ul',name:'6 ti septemvri'},
  commercial_evidence:{
    checked_at:checked, source:'imot_detail', review_only:true, rule:'imot-commercial-v1', observation_id:'2',
    street_label:'ул. 6-ти септември', floor:{status:'structured',value:0},
    vat:{status:'structured',value:'not_charged'}, attributes:{
      storeys:5, construction:'brick', commissioning:[2000,2004], gas:false, tec:'local',
    },
  },
}
if(query.has('long')) {
  subject.street_clue.name='a'.repeat(65)
  subject.commercial_evidence=null
}
if(query.has('conflict')) subject.commercial_evidence.street_label='ул. Примерна'
const props = {
  offer:subject, detail:!query.has('card'), now:Date.parse(checked)+(query.has('expired') ? 8*86400000 : 1),
  sale:false, market:{clocks:{imot:checked},scan_status:{}},
}
createApp({render:()=>h(Evidence, props)}).mount('#app')
</script></html>`

const server = await createServer({
  root, appType: 'custom', configFile: false, plugins: [vue()],
  resolve: { alias: { '@': resolve(root, 'src') } },
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: ['vue'] },
})
server.middlewares.use('/synthetic.html', async (_, res) => {
  res.setHeader('content-type', 'text/html')
  res.end(await server.transformIndexHtml('/synthetic.html', fixture))
})
let browser
try {
  await server.listen()
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin && !url.pathname.startsWith('/api/')) return route.continue()
    errors.push('Unexpected request outside the fixture')
    return route.abort()
  })
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    for (const language of ['en', 'bg']) {
      for (const mode of ['live', 'long', 'expired', 'card', 'conflict']) {
        await page.goto(origin + '/synthetic.html?language=' + language + '&' + mode)
        const evidence = page.locator('.evidence')
        await evidence.waitFor({ timeout: 5000 })
        const text = await evidence.innerText()
        const detail = mode === 'live' || mode === 'conflict'
        assert.equal(text.includes('ул. 6-ти септември'), mode === 'live')
        assert.equal(text.includes('2000–2004'), detail)
        assert.equal(text.includes(language === 'bg' ? 'Не се начислява ДДС' : 'VAT not charged'), detail)
        assert.equal(text.includes('Примерна'), false)
        assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
        if (mode === 'live' && process.argv[3]) {
          await evidence.screenshot({ path: resolve(process.argv[3], 'example-' + width + '-' + language + '.png') })
        }
      }
    }
  }
  assert.deepEqual(errors, [])
  console.log('30 desktop and mobile cases passed in English and Bulgarian.')
} finally {
  await browser?.close()
  await server.close()
}
