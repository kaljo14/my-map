import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build, createServer } from 'vite'
import vue from '@vitejs/plugin-vue'

const data = execFileSync('python3', ['local/snapshot.py'], {
  maxBuffer: 32e6,
  encoding: 'utf8',
})
const { addresses, retail, roads, places, omitted } = JSON.parse(data)
console.log({
  address: addresses.length,
  bulgarianProperties: retail.length,
  omitted,
  streets: roads.length,
  places: places.length,
})

const options = {
  configFile: false,
  envFile: false,
  publicDir: resolve('public'),
  resolve: {
    alias: { '@': resolve('src'), '@clerk/vue': resolve('local/guest.js') },
  },
  plugins: [
    vue(),
    {
      name: 'local-snapshot',
      transform(code, id) {
        if (!id.endsWith('/usePlacesDeckLayer.ts')) return
        return code.replace(
          /\/icons\/marker-[a-z]+\.svg/g,
          (path) =>
            'data:image/svg+xml;base64,' +
            readFileSync('public' + path).toString('base64'),
        )
      },
      resolveId(id) {
        if (id === 'virtual:snapshot') return '\0snapshot'
      },
      load(id) {
        if (id === '\0snapshot')
          return 'export default JSON.parse(' + JSON.stringify(data) + ')'
      },
    },
  ],
}
if (process.argv.includes('--build')) {
  const { output } = await build({
    ...options,
    build: {
      write: false,
      cssCodeSplit: false,
      rollupOptions: {
        input: resolve('local/main.js'),
        output: { format: 'iife', inlineDynamicImports: true },
      },
    },
  })
  // A file:// snapshot has no asset server. Embed Vite's classic worker
  // bundle and use MapLibre's .cjs suffix to select the classic loader.
  const worker = output.find((o) => o.fileName.includes('maplibre-gl-worker-'))
  const js = output.find((o) => o.type === 'chunk').code.replaceAll(
    '/' + worker.fileName,
    'data:text/javascript;base64,' + Buffer.from(worker.source).toString('base64') + '#.cjs',
  )
  const css = output.find((o) => o.fileName.endsWith('.css')).source
  const html = readFileSync('local/index.html', 'utf8').replace(
    '<script type="module" src="./main.js"></script>',
    () =>
      '<style>' +
      css +
      '</style><script>' +
      js
        .replaceAll(
          '/log.png',
          'data:image/png;base64,' +
            readFileSync('public/log.png').toString('base64'),
        )
        .replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
  mkdirSync('local-preview', { recursive: true })
  writeFileSync('local-preview/index.html', html)
  console.log(resolve('local-preview/index.html'))
} else {
  const server = await createServer({
    ...options,
    server: {
      host: '127.0.0.1',
      port: 8888,
      open: '/local/',
    },
  })
  await server.listen()
  console.log(new URL('local/', server.resolvedUrls.local[0]).href)
}
