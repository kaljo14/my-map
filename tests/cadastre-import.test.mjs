import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const importer = fileURLToPath(new URL('../local/import_cadastre.py', import.meta.url))
const ring = [[23, 42], [23.001, 42], [23, 42.001], [23, 42]]

function prepare(t, coordinates = [[ring]]) {
  const dir = mkdtempSync(join(tmpdir(), 'building-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const input = join(dir, 'input.geojson')
  const output = join(dir, 'output.geojson')
  const units = join(dir, 'units.csv')
  writeFileSync(input, JSON.stringify({
    type: 'FeatureCollection', features: [{
      type: 'Feature',
      properties: { code: '68134.2.3.4', address: 'Тест', owner: 'private' },
      geometry: { type: 'MultiPolygon', coordinates, extra: 'private' },
    }],
  }))
  return {
    output,
    run(csv) {
      const args = [importer, input, output, '--building-id', 'code']
      if (csv) {
        writeFileSync(units, 'ID;kind;floor;area;owner\n' + csv)
        args.push('--units', units, '--unit-id', 'ID', '--delimiter', ';', '--retail-value', 'магазин')
      }
      return spawnSync('python3', args, { encoding: 'utf8' })
    },
  }
}

test('joins apartment and retail units by exact parent and drops private fields', t => {
  const { run, output } = prepare(t)
  const result = run('68134.2.3.4.1;apartment;2;43,5;private\n68134.2.3.4.2;магазин;0;;private')
  assert.equal(result.status, 0, result.stderr)
  const data = readFileSync(output, 'utf8')
  assert.ok(!data.includes('private'))
  assert.deepEqual(JSON.parse(data).features[0].properties, {
    building_id: '68134.2.3.4', address: 'Тест',
    units: [
      { id: '68134.2.3.4.1', kind: 'apartment', floor: '2', area: 43.5 },
      { id: '68134.2.3.4.2', kind: 'retail', floor: '0' },
    ],
  })
  assert.equal(run().status, 2)
  assert.equal(readFileSync(output, 'utf8'), data)
})

test('rejects invalid units and malformed footprints before writing', t => {
  const { run, output } = prepare(t)
  for (const csv of [
    '68134.2.3.5.1;apartment;;;',
    '68134.2.3.4.1;other;;;',
    '68134.2.3.4.1;магазин;;NaN;',
    '68134.2.3.4.1;магазин;;;\n68134.2.3.4.1;магазин;;;',
  ]) {
    assert.equal(run(csv).status, 2)
    assert.equal(existsSync(output), false)
  }
  for (const invalid of [ring.slice(0, 3), ring.map(([x, y]) => [y, x])]) {
    assert.equal(prepare(t, [[invalid]]).run().status, 2)
  }
})
