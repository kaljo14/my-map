import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compareLimit, mapColors, neighborhoodRows, neighborhoodScale, toggleNeighborhood,
} from '../src/components/monitor/neighborhoodAnalytics.ts'

const row = (name, count, median, n = 10, unpinned) => ({ name, count, median, n, unpinned })

test('neighborhood search uses aliases and transliteration without replacing inventory names', () => {
  const rows = [row('Център', 7, null), row('Бъкстон', 3, 5), row('Младост 2', 42, 12)]
  assert.deepEqual(neighborhoodRows(rows, ' cen ', 'name', true), [rows[0]])
  assert.deepEqual(neighborhoodRows(rows, 'BUXTON', 'name', true), [rows[1]])
  assert.deepEqual(neighborhoodRows(rows, 'mladost 2', 'name', true), [rows[2]])
  assert.deepEqual(neighborhoodRows(rows, 'no match', 'name', true), [])
})

test('sort keeps nulls last in both directions, preserves zero and does not mutate input', () => {
  const rows = [row('Младост 10', 4, null), row('Младост 2', 9, 20, 10, 0), row('Център', 3, 30, 10, 2)]
  assert.deepEqual(neighborhoodRows(rows, '', 'median', false), [rows[2], rows[1], rows[0]])
  assert.deepEqual(neighborhoodRows(rows, '', 'median', true), [rows[1], rows[2], rows[0]])
  assert.deepEqual(neighborhoodRows(rows, '', 'unpinned', true), [rows[1], rows[2], rows[0]])
  assert.deepEqual(neighborhoodRows(rows, '', 'name', true), [rows[1], rows[0], rows[2]])
  assert.equal(rows[0].name, 'Младост 10')
})

test('comparison caps exact API names at five and always allows removal', () => {
  const names = ['Център', 'Center', 'Бъкстон', 'Младост 1', 'Младост 2', 'Лозенец']
  const selected = names.reduce(toggleNeighborhood, [])
  assert.deepEqual(selected, names.slice(0, compareLimit))
  assert.deepEqual(toggleNeighborhood(selected, 'Center'), names.slice(0, 1).concat(names.slice(2, 5)))
})

test('price scale excludes small samples, missing medians and names without geometry', () => {
  const rows = [
    row('a', 100, 15), row('b', 93, 30, 9), row('c', 34, null),
    row('d', 10, 27), row('not mapped', 888, 300),
  ]
  const lookup = new Map(rows.map(r => [r.name, r]))
  const boundaries = new Map([['A1', 'a'], ['A2', 'a'], ['B', 'b'], ['C', 'c'], ['D', 'd']])
  const price = neighborhoodScale(boundaries, lookup, 'median')
  assert.deepEqual([price.min, price.max], [15, 27])
  assert.deepEqual([...price.colors], [['A1', mapColors[0]], ['A2', mapColors[0]], ['D', mapColors[3]]])
  const count = neighborhoodScale(boundaries, lookup, 'count')
  assert.deepEqual([count.min, count.max], [10, 100])
  assert.equal(count.colors.size, 5)
})

test('scale handles a single value and no values without inventing bins', () => {
  const boundaries = new Map([['A', 'a']])
  const lookup = new Map([['a', row('a', 0, null, 0)]])
  const count = neighborhoodScale(boundaries, lookup, 'count')
  assert.deepEqual([count.min, count.max, count.colors.get('A')], [0, 0, mapColors[1]])
  assert.deepEqual(neighborhoodScale(boundaries, lookup, 'median'), {
    min: null, max: null, colors: new Map(),
  })
})
