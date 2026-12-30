import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const directory = new URL('../public/intelligence/', import.meta.url)
const read = (file) => readFileSync(new URL(file, directory))
const { layers, width, height, nodata, crs, west, north, cellSize, encoding } =
  JSON.parse(read('environment.json'))
const trees = read('canopy.bin')
const heat = read('heat.bin')
const land = read('landuse.bin')

test('Sofia environmental layers preserve the grid, byte order, credits and edition', () => {
  assert.deepEqual(
    [crs, west, north, width, height, cellSize, encoding, nodata],
    ['EPSG:3035', 5388000, 2300000, 520, 510, 100, 'uint16le', 65535],
  )
  for (const [key, spec] of Object.entries(layers)) {
    assert.equal(spec.file, key + '.bin')
    const data = read(spec.file)
    assert.equal(data.length, width * height * 2 * spec.bands.length)
    assert.equal(createHash('sha256').update(data).digest('hex'), spec.sha256)
    assert.match(spec.license, /^https:\/\//)
    assert.match(spec.doi, /^https:\/\/doi\.org\//)
    assert.ok(spec.attribution && spec.edition)
  }
  assert.deepEqual(layers.heat.bands, ['relativeTemperature', 'observations'])
  assert.equal(layers.heat.scenes.length, 17)
  const dates = layers.heat.scenes.map(({ scene }) => scene.split('_')[3])
  assert.equal(new Set(dates).size, dates.length)
  assert.ok(dates.every((date) => /^202[456]0[678]\d\d$/.test(date)))
})

test('tree share, dominant land use and paired heat values retain missing cells', () => {
  let validLand = 0
  let validHeat = 0
  const classes = new Set()
  for (let i = 0; i < width * height; i++) {
    assert.ok(trees.readUInt16LE(i * 2) <= 100)
    const type = land.readUInt16LE(i * 2)
    if (type !== nodata) {
      validLand++
      classes.add(type)
    }
    const raw = heat.readUInt16LE(i * 4)
    const count = heat.readUInt16LE(i * 4 + 2)
    assert.equal(raw === nodata, count === nodata)
    if (raw !== nodata) {
      validHeat++
      assert.ok(count >= 4 && count <= layers.heat.scenes.length)
      assert.ok(raw >= 700 && raw <= 1300)
    }
  }
  assert.deepEqual(classes, new Set([1, 2, 3, 4, 5, 6, 7, 8]))
  assert.deepEqual([validLand, validHeat], [250692, 254813])
  assert.deepEqual(layers.landuse.validCells, [validLand])
  assert.deepEqual(layers.heat.validCells, [validHeat, validHeat])
  assert.deepEqual(layers.canopy.validCells, [width * height])
})

test('two reviewed Sofia cells have distinct land use, cover and surface temperature', () => {
  function sample(row, col) {
    const i = row * width + col
    return [
      trees.readUInt16LE(i * 2),
      land.readUInt16LE(i * 2),
      (heat.readUInt16LE(i * 4) - 1000) / 10,
      heat.readUInt16LE(i * 4 + 2),
    ]
  }
  // 23.321 E, 42.696 N and 23.348 E, 42.678 N.
  assert.deepEqual(sample(266, 214), [6, 2, 4.2, 17])
  assert.deepEqual(sample(282, 239), [100, 4, -8, 15])
})

test('the map reads the same two coordinates and respects missing heat values', async () => {
  const { register } = await import('node:module')
  register('./source-loader.mjs', import.meta.url)
  const { cellIndex, readGrid, sample } =
    await import('../src/composables/intelligenceGrid.ts')
  const a = cellIndex(23.321, 42.696)
  const b = cellIndex(23.348, 42.678)
  assert.deepEqual([a, b], [266 * width + 214, 282 * width + 239])
  for (const [file, key, values] of [
    [heat, 'SurfaceHeat', [4.2, -8]],
    [trees, 'TreeCover', [6, 100]],
    [land, 'LandUse', [2, 4]],
  ]) {
    const bytes = file.buffer.slice(
      file.byteOffset,
      file.byteOffset + file.byteLength,
    )
    const grid = readGrid(key, bytes)
    assert.deepEqual([sample(grid, key, a), sample(grid, key, b)], values)
    assert.equal(sample(grid, key, cellIndex(0, 0)), null)
    if (key === 'SurfaceHeat') {
      const firstGap = grid.indexOf(nodata)
      assert.ok(firstGap >= 0)
      assert.equal(sample(grid, key, firstGap / 2), null)
    }
  }
})
