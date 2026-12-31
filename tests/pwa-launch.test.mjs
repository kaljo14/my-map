import assert from 'node:assert/strict'
import { register } from 'node:module'
import { test } from 'node:test'
import { createMemoryHistory, createRouter } from 'vue-router'

register('./source-loader.mjs', import.meta.url)

test('Home Screen shortcuts skip the landing page and respect sign-in and deep links', async t => {
  // Use the real routes and auth guards without mounting the views or contacting Clerk.
  t.mock.module('vue-router', { namedExports: { createRouter, createWebHistory: createMemoryHistory } })
  const { default: router, pendingRoute } = await import('../src/router/index.ts')
  const { syncAuthState } = await import('../src/services/auth.ts')
  for (const route of router.getRoutes()) {
    if (route.components) route.components.default = {}
  }
  const previous = globalThis.window
  t.after(() => { globalThis.window = previous })
  globalThis.window = {
    matchMedia: query => ({ matches: query === '(display-mode: standalone)' }),
    navigator: {},
  }

  syncAuthState(false, null, true)
  await router.push('/')
  assert.equal(router.currentRoute.value.name, 'sign-in')
  assert.equal(router.currentRoute.value.query.returnTo, '/monitor')
  await router.push('/')
  assert.equal(pendingRoute.value, undefined, 'Reopening Home while signed out should leave sign-in usable')

  syncAuthState(true, { id: 'test' }, true)
  await router.push(router.currentRoute.value.query.returnTo)
  assert.equal(router.currentRoute.value.fullPath, '/monitor')
  const link = '/monitor/inventory?market=rent&mode=split#offers'
  await router.push(link)
  assert.equal(router.currentRoute.value.fullPath, link)

  window.matchMedia = () => ({ matches: false })
  window.navigator.standalone = true
  await router.push('/#features')
  assert.equal(router.currentRoute.value.fullPath, '/monitor')
  await router.push('/')
  assert.equal(pendingRoute.value, undefined, 'Reopening Home on Overview must not leave the loader up')

  syncAuthState(false, null, true)
  await router.push(link)
  assert.equal(router.currentRoute.value.name, 'sign-in')
  assert.equal(router.currentRoute.value.query.returnTo, link)

  window.navigator.standalone = false
  await router.push('/')
  assert.equal(router.currentRoute.value.name, 'home')
})
