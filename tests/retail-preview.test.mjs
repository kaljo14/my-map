import { register } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
register('./source-loader.mjs', import.meta.url)
const { previewForTab, retailPreview } = await import('../src/retailPreview.ts')

function tab() {
  const values = new Map()
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
}

test('retail tools stay hidden by default and opt in only the chosen tab until exit', () => {
  const a = tab()
  const b = tab()
  assert.equal(retailPreview, false)
  assert.equal(previewForTab('?market=sale', a), false)
  assert.equal(previewForTab('?retailPreview=1', a), true)
  assert.equal(previewForTab('?market=sale', a), true)
  assert.equal(previewForTab('', b), false)
  assert.equal(previewForTab('?retailPreview=0', a), false)
  assert.equal(previewForTab('', a), false)
  assert.equal(previewForTab('?retailPreview=1&retailPreview=0', a), false)
  assert.equal(previewForTab('?retailPreview=true', a), false)
})

test('blocked session storage cannot enable the preview by default or break property views', () => {
  const blocked = new Proxy({}, { get: () => { throw Error('Storage disabled') } })
  assert.equal(previewForTab('', blocked), false)
  assert.equal(previewForTab('?retailPreview=1', blocked), true)
  assert.equal(previewForTab('?retailPreview=0', blocked), false)
})
