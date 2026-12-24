import test from 'node:test'
import assert from 'node:assert/strict'
import { linePath, summarize, timeline } from '../src/components/monitor/marketTimeline.ts'

const row = (day, n = 1) => ({
  day, completed: 1, median: n * 100, active: n, new: n, withdrawn: null, cut: 0, increase: n,
})

test('daily series fills absent dates across leap day without turning missing values into zeros', () => {
  const groups = timeline([row('2024-03-01'), row('2024-02-28')], 'Daily')
  assert.deepEqual(groups.map(g => g.current[0].day), ['2024-02-28', '2024-02-29', '2024-03-01'])
  assert.deepEqual(summarize(groups[1].current, 'cut'), { value: null, partial: true })
  assert.deepEqual(summarize(groups[2].current, 'cut'), { value: 0, partial: false })
  assert.deepEqual(timeline([], 'Daily'), [])
})

test('weekly windows start on Monday and aggregate each metric using its observed days', () => {
  const groups = timeline([row('2026-03-29'), row('2026-03-30', 2), row('2026-04-01', 5)], 'Weekly')
  assert.deepEqual(groups.map(g => g.current.length), [1, 3])
  const days = groups[1].current
  assert.deepEqual(summarize(days, 'median'), { value: 500, partial: true })
  assert.deepEqual(summarize(days, 'active'), { value: 5, partial: true })
  assert.deepEqual(summarize(days, 'increase'), { value: 7, partial: true })
  assert.deepEqual(summarize(days, 'withdrawn'), { value: null, partial: true })
})

test('previous observations follow current monthly window lengths, including absent days', () => {
  const groups = timeline(
    [row('2026-01-31'), row('2026-02-02')],
    'Monthly',
    [row('2026-01-28'), row('2026-01-30')],
  )
  assert.deepEqual(groups.map(g => g.previous.map(d => d.day)), [['2026-01-28'], ['2026-01-29', '2026-01-30']])
  assert.deepEqual(summarize(groups[1].previous, 'new'), { value: 1, partial: true })
  assert.deepEqual(summarize([row('2026-01-28')], 'new', 2), { value: 1, partial: true })
})

test('SVG paths break at missing and incomplete points', () => {
  const points = [0, 3, null, 2, 4, 6].map((y, x) => ({ x, y, partial: x === 4 }))
  assert.equal(linePath(points), 'M0,0L1,3M3,2M5,6')
})

test('markers preserve isolated values and distinguish partial samples from zeros and gaps', async () => {
  const { markerPaths } = await import('../src/components/monitor/marketTimeline.ts')
  const paths = markerPaths([
    { x: 5, y: 0, partial: false }, { x: 6, y: null, partial: true }, { x: 7, y: 2, partial: true },
  ])
  assert.equal(paths.solid.match(/M/g).length, 1)
  assert.equal(paths.hollow.match(/M/g).length, 1)
  assert.doesNotMatch(paths.hollow, /null/)
})

test('sparse custom links cannot expand the timeline to millions of rows', () => {
  const groups = timeline([row('1900-01-01'), row('9999-12-30')], 'Daily')
  assert.equal(groups.length, 2)
})

test('aggregates attribute each stock metric to its own last eligible sample and flag partial event counts', async () => {
  const { snapshotFor } = await import('../src/components/monitor/marketTimeline.ts')
  const days = [
    { ...row('2026-03-26'), n: 10 },
    { ...row('2026-03-27'), n: 0, median: null, active: 0, activity: 'partial' },
  ]
  assert.equal(snapshotFor(days, 'median').day, '2026-03-26')
  assert.equal(snapshotFor(days, 'active').day, '2026-03-27')
  assert.equal(snapshotFor(days, 'cut'), undefined)
  assert.deepEqual(summarize(days, 'cut'), { value: 0, partial: true })
  assert.deepEqual(summarize(days, 'active'), { value: 0, partial: false })
  const gap = { ...row('2026-03-28'), active: null, median: null, snapshot: 'sparse' }
  assert.equal(snapshotFor([gap], 'median').snapshot, 'sparse')
})
