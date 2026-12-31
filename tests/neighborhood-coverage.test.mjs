import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { neighborhoodCoverage } = await import('../src/api/marketAreas.ts')

test('abbreviations select just the advertised zone, never the adjoining neighborhood or zoo', async () => {
  const { listingDistricts, districtBounds, boundaryNames } = await import('../src/api/listingDistricts.ts')
  const { marketAreas } = await import('../src/api/marketAreas.ts')
  const cases = [
    ['ПЗ Илиянци', 'ПРОМИШЛЕНА ЗОНА ИЛИЯНЦИ', 'КВ. ИЛИЯНЦИ'],
    ['ПЗ Хладилника', 'ПРОМИШЛЕНА ЗОНА ХЛАДИЛНИКА', 'КВ. ХЛАДИЛНИКА'],
    ['ж.гр.Зоопарк', 'ЖИЛИЩНА ГРУПА - ЗООПАРК', 'ЗООПАРК'],
  ]
  for (const [label, expected, neighbor] of cases) {
    const mapped = listingDistricts([label])
    assert.deepEqual([...mapped], [[expected, label]])
    assert.ok(districtBounds(label))
    const offer = Object.freeze({ neighborhood: label, lat: null, lng: null })
    assert.deepEqual([...marketAreas([offer], boundaryNames)], [[expected, [offer]]])
    assert.equal(neighborhoodCoverage([{ name: label, unpinned: 2 }], [neighbor]).total, 0)
    assert.equal(neighborhoodCoverage([{ name: label + ' 2', unpinned: 2 }], boundaryNames).total, 0)
  }
  for (const label of ['Кремиковци', 'Оборище', 'Овча купел', 'СПЗ Слатина', 'ПЗ Зоопарк']) {
    assert.equal(neighborhoodCoverage([{ name: label, unpinned: 1 }], boundaryNames).total, 0)
  }
})

test('neighborhood coverage counts only unpinned listings with a unique safe boundary', () => {
  const names = ['Център', 'Лозенец', 'Изгрев', 'Борово', 'Borovo']
  const rows = [
    { name: 'Center', count: 100, unpinned: 2 },
    { name: 'Лозенец', count: 15, unpinned: 7 },
    { name: 'Изгрев', unpinned: 40 },
    { name: 'Борово', unpinned: 30 },
    { name: 'Unknown', unpinned: 500 },
  ]
  assert.deepEqual(neighborhoodCoverage(rows, names), {
    total: 9, areas: [{name: 'Лозенец', count: 7}, {name: 'Center', count: 2}],
  })
  assert.equal(neighborhoodCoverage([{name: 'Center'}], names).total, 0)
})

test('grouped Lozen outlines count once and a specific village remains independently selectable', async () => {
  const { listingDistricts, districtBounds, boundaryNames } = await import('../src/api/listingDistricts.ts')
  const districts = ['с. Лозен', 'с. Горни Лозен']
  const chosen = listingDistricts(districts, 'с. Лозен')
  for (const n of ['С. ДОЛНИ ЛОЗЕН', 'С. ГОРНИ ЛОЗЕН']) assert.equal(chosen.get(n), 'с. Лозен')
  assert.equal(listingDistricts(districts).get('С. ГОРНИ ЛОЗЕН'), 'с. Горни Лозен')
  assert.ok(districtBounds('с. Лозен'))
  assert.equal(neighborhoodCoverage([{ name: 'с. Лозен', unpinned: 30 }], boundaryNames).total, 30)
  assert.equal(neighborhoodCoverage([{ name: 'с. Лозен', unpinned: 30 }], ['С. ГОРНИ ЛОЗЕН']).total, 0)
  assert.equal(listingDistricts(['Западен парк']).has('ЗАПАДЕН ПАРК'), false)
  assert.equal(listingDistricts(['Западен парк']).get('ЖК. ЗАПАДЕН ПАРК'), 'Западен парк')
})
