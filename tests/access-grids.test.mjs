import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const dir = new URL('../public/intelligence/', import.meta.url)
const read = (name) => readFileSync(new URL(name, dir))
const meta = JSON.parse(read('grids.json'))
const digest = (data) => createHash('sha256').update(data).digest('hex')

test('Sofia access assets share the 100 m census grid and carry source and integrity information', () => {
  const { crs, west, north, width, height, cellSize, encoding, nodata } = meta
  assert.deepEqual(
    [crs, west, north, width, height, cellSize, encoding, nodata],
    ['EPSG:3035', 5388000, 2300000, 520, 510, 100, 'uint16le', 65535],
  )
  for (const [key, layer] of Object.entries(meta.layers)) {
    const data = read(key + '.bin')
    assert.equal(layer.file, key + '.bin')
    assert.equal(data.length, width * height * layer.bands.length * 2)
    assert.equal(digest(data), layer.sha256)
    assert.match(layer.attribution, /European Union/)
    assert.match(layer.download, /^https:\/\//)
  }
  assert.equal(
    meta.layers.population.worldPopLicense,
    'https://creativecommons.org/licenses/by/4.0/',
  )
})

test('service grids keep the two original bands and distinguish valid zeroes from gaps', () => {
  for (const [key, units, mean, a, b, partial] of [
    ['schools', 'm', 'mean3', [332, 409], [572, 749], [276, 225, 276]],
    ['healthcare', 's', 'mean3', [239, 280], [130, 185], [299, 253, 8]],
    ['charging', 'm', 'mean5', [850, 1102], [273, 516], [254, 158, 77]],
  ]) {
    const layer = meta.layers[key]
    assert.equal(layer.units, units)
    assert.deepEqual(layer.bands, ['nearest', mean])
    const data = read(layer.file)
    function sample(row, col) {
      const i = 4 * (row * meta.width + col)
      return [data.readUInt16LE(i), data.readUInt16LE(i + 2)]
    }
    // Projected cells for (23.321 E, 42.696 N) and (23.350 E, 42.660 N).
    assert.deepEqual(sample(266, 214), a)
    assert.deepEqual(sample(301, 244), b)
    assert.deepEqual(sample(partial[0], partial[1]), [partial[2], meta.nodata])
    if (key === 'charging') assert.deepEqual(sample(327, 217), [0, 739])
    let validFirst = 0,
      validMean = 0
    for (let i = 0; i < data.length; i += 4) {
      const nearest = data.readUInt16LE(i),
        avg = data.readUInt16LE(i + 2)
      if (nearest !== meta.nodata) validFirst++
      if (avg !== meta.nodata) {
        validMean++
        assert.ok(nearest <= avg)
      }
    }
    assert.deepEqual([validFirst, validMean], layer.validCells)
  }
})

test('every modeled 10×10 block sums to its GeoPulse census parent or stays entirely unknown', () => {
  const data = read('population.bin')
  const parents = Buffer.alloc(((meta.width * meta.height) / 100) * 2)
  let index = 0,
    cells = 0,
    sum = 0
  for (let row = 0; row < meta.height; row += 10) {
    for (let col = 0; col < meta.width; col += 10) {
      let total = 0,
        present = 0
      for (let y = row; y < row + 10; y++) {
        for (let x = col; x < col + 10; x++) {
          const n = data.readUInt16LE(2 * (y * meta.width + x))
          if (n === meta.nodata) continue
          total += n
          present++
        }
      }
      assert.ok(present === 0 || present === 100)
      parents.writeUInt16LE(present ? total : meta.nodata, index)
      index += 2
      if (present) cells++
      sum += total
    }
  }
  assert.deepEqual([cells, sum], [2002, 1308202])
  // Independently packed from migration 67. No sibling repository is needed in CI.
  assert.equal(
    digest(parents),
    'fa98524f57e1e2244cefe69ba6e5fdb31564b888dcf6d8512f2b6686bd5cdca2',
  )
})
