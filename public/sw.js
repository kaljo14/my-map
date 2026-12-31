// Only handle page loads. Leave API calls, tiles, assets and Clerk requests to the browser.
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || request.mode !== 'navigate') return

  const { origin, pathname } = new URL(request.url)
  if (origin !== self.location.origin) return
  if (pathname !== '/' && !/^\/(monitor|map|features|sign-in|property-history|retail\/shops)(\/|$)/.test(pathname)) return

  event.respondWith(fetch(request).catch(offlinePage))
})

// Keep the fallback in the worker itself. No cached sessions or stale app bundles.
function offlinePage() {
  return new Response(`<!doctype html>
<html lang="bg">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#101013">
    <title>Lonctus</title>
    <style>
      body {
        margin: 0; min-height: 100vh; min-height: 100dvh;
        display: grid; place-items: center; text-align: center;
        color: #f5f0e8; background: radial-gradient(ellipse at 50% 45%, #302019, #101013 65%);
        font: 16px/1.5 system-ui, sans-serif;
      }
      main { max-width: 22rem; padding: 1.5rem }
      strong { font-size: .8rem; letter-spacing: .26em; text-transform: uppercase; color: #ee9b7d }
      h1 { margin: 1rem 0 .5rem; font-size: 1.7rem; line-height: 1.2 }
      p { margin: 0 0 1.5rem; color: #ebd5c7 }
      button {
        background: #ee9b7d; color: #101013; font: inherit; font-weight: 600;
        border: 0; border-radius: .5rem; padding: .8rem 1.5rem; cursor: pointer;
      }
    </style>
  </head>
  <body>
    <main>
      <strong>Lonctus</strong>
      <h1>Няма връзка</h1>
      <p>Проверете интернет връзката си, за да отворите картата и обявите.</p>
      <button type="button" onclick="location.reload()">Опитайте отново</button>
    </main>
    <script>
      try {
        if (localStorage.getItem('lonctus.language') === 'en') {
          document.documentElement.lang = 'en'
          document.querySelector('h1').textContent = 'Unable to connect'
          document.querySelector('p').textContent = 'Check your internet connection to view the map and listings.'
          document.querySelector('button').textContent = 'Try again'
        }
      } catch { /* Leave the default language when storage is disabled. */ }
    </script>
  </body>
</html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    status: 503,
  })
}
