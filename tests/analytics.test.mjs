import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { analyticsRows, analyticsCsv, observedTotal, previousRange, sofiaMidnight, validRange } =
  await import('../src/api/analytics.ts')

test('calendar separates unobserved, failed and quiet days and counts repeated edits', () => {
  const rows = analyticsRows({
    scan_days: [
      { day: '2026-03-28', completed: 3, portals: 2 },
      { day: '2026-03-29', completed: 0, portals: 0 },
      { day: '2026-03-31', completed: 1, portals: 1 },
    ],
    daily: [
      { day: '2026-03-28', label: 'cut', count: 2 },
      { day: '2026-03-28', label: 'cut', count: 1 },
      { day: '2026-03-28', label: 'terms_changed', count: 16 },
    ],
  }, { start: '2026-03-27', end: '2026-04-01' },
  [{ day: '2026-03-28', active: 12, median: 9.5 }])
  assert.deepEqual(rows.map(d => d.cut), [null, 3, null, null, 0, null])
  assert.equal(observedTotal(rows, 'cut'), 3)
  assert.equal(observedTotal(rows, 'increase'), 0)
  assert.equal(observedTotal(rows.slice(2, 4), 'cut'), null)
  assert.equal(rows[1].active, 12)
  assert.equal(rows[4].active, null)
  assert.match(analyticsCsv(rows, false), /EUR\/m²\/month/)
  assert.doesNotMatch(analyticsCsv(rows, true), /month/)
  assert.match(analyticsCsv(rows, true), /2026-03-30,0,0,,,,,,,/)
})

test('previous calendar period and Sofia midnight honor daylight saving', () => {
  assert.deepEqual(previousRange({ start: '2026-03-30', end: '2026-04-01' }),
    { start: '2026-03-27', end: '2026-03-29' })
  assert.equal(sofiaMidnight('2026-03-30') - sofiaMidnight('2026-03-29'), 23 * 3600000)
  assert.equal(sofiaMidnight('2026-10-26') - sofiaMidnight('2026-10-25'), 25 * 3600000)
})

test('no scans returns no fabricated history', () => {
  assert.deepEqual(analyticsRows({}), [])
  assert.deepEqual(analyticsRows({}, { start: '2026-02-01', end: '2026-01-01' }), [])
})

test('baseline-only collection does not imply zero changes', () => {
  const rows = analyticsRows({ scan_days: [{ day: '2026-03-28', completed: 1, portals: 1, baselines: 1 }] })
  assert.equal(observedTotal(rows, 'new'), null)
  assert.equal(observedTotal(rows, 'cut'), null)
})

test('custom periods require real ordered calendar dates', () => {
  const range = (start, end) => validRange({ start, end })
  assert.equal(range('2026-02-29', '2026-03-01'), false)
  assert.equal(range('2026-02-28', ''), false)
  assert.equal(range('2026-02-28', '2026-02-27'), false)
  assert.equal(range('2024-02-29', '2024-02-29'), true)
})
