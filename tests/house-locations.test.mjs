import { register } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
register('./source-loader.mjs', import.meta.url)
const { houseLocation, settlementPoint } = await import('../src/api/houseLocations.ts')

test('towns, villages and railway settlements keep their own positions in both languages', () => {
  for (const [name, english, lng, lat] of [
    ['гр. Костенец', 'Kostenets, city', 23.858, 42.31],
    ['с. Костенец', 'Kostenets village', 23.824, 42.268],
    ['Елин Пелин', 'Elin Pelin', 23.602, 42.669],
    ['Гара Елин Пелин', 'village Elin Pelin', 23.584, 42.629],
    ['Бов', 'Bov', 23.375, 43.032],
    ['Гара Бов', 'Gara Bov', 23.354, 43.022],
    ['Лакатник', 'Lakatnik', 23.408, 43.053],
    ['Гара Лакатник', 'Gara Lakatnik', 23.383, 43.084],
  ]) {
    const place = settlementPoint(name)
    assert.equal(place?.name, name)
    assert.ok(Math.abs(place.center[0] - lng) < 0.001 && Math.abs(place.center[1] - lat) < 0.001, name)
    assert.deepEqual(settlementPoint(english), place, english)
  }
})

test('portal names and locality aliases resolve to approximate areas', () => {
  for (const [name, ...labels] of [
    ['с. Костенец', 'с.Костенец', 'село Костенец'],
    ['Гара Елин Пелин', 'с. Елин Пелин', '  GARA   ELIN PELIN '],
    ['Клисура', 'с. Клисура (Самоков)'],
    ['Нови Искър', 'гр.Нови Искър', 'Novi Iskar'],
    ['Горна Василица', 'Gorna Vasilica', 'Gorna Vasilitsa'],
    ['в.з. Ярема', 'в.з.Ярема', 'v.z. Yarema'],
    ['к.к. Боровец', 'Боровец', 'Borovets'],
    ['м-т Мечката', 'Мечката', 'в.з. Мечката'],
  ]) {
    for (const neighborhood of labels) {
      assert.deepEqual(
        houseLocation({ neighborhood }),
        { name, kind: 'area', center: settlementPoint(name).center },
        neighborhood,
      )
    }
  }
})

test('use the structured name first, then address, then an explicit location in the description', () => {
  const description = 'Къща в с. Горна Малина, на 20 км от гр. Елин Пелин.'
  const address_text = 'област София, гр. Самоков, ул. Рила'
  assert.equal(houseLocation({ neighborhood: 'Белчин', address_text, description })?.name, 'Белчин')
  assert.equal(houseLocation({ address_text, description })?.name, 'Самоков')
  assert.equal(houseLocation({ neighborhood: 'София област', description })?.name, 'Горна Малина')
  assert.equal(houseLocation({ description: 'Вила в к.к. Боровец.' })?.name, 'к.к. Боровец')
  assert.equal(houseLocation({ description: 'Имот в Своге. Офис на агенцията в гр. Костинброд.' })?.name, 'Своге')
  assert.equal(houseLocation({ description: 'A house in the village of Novi Han.' })?.name, 'Нови хан')
})

test('leave a house unplaced for missing, ambiguous or conflicting names and nearby towns', () => {
  for (const offer of [
    { neighborhood: null, address_text: null, description: null },
    { neighborhood: 'Костенец' },
    { neighborhood: 'Kostenets' },
    { description: 'Продават се къщи в с. Белчин и с. Горна Малина.' },
    { description: 'Имот на 10 км от гр. Самоков.' },
    { description: 'Къща близо до село Белчин.' },
    { description: 'Офис на агенцията в Своге.' },
    { description: 'House 15 km from town Elin Pelin.' },
    { lat: 42.7, lng: null },
    { lat: 0, lng: 0 },
  ])
    assert.equal(houseLocation(offer), undefined, JSON.stringify(offer))
})

test('prefer nearby portal or resolved building pins and keep the raw listing unchanged', () => {
  const offer = Object.freeze({ neighborhood: 'Божурище', lng: 23.197, lat: 42.764 })
  assert.deepEqual(houseLocation(offer), { kind: 'pin', name: 'Божурище', center: [23.197, 42.764] })
  assert.equal(houseLocation({ ...offer, neighborhood: null })?.kind, 'pin')
  const resolution = { building_id: 'a', lng: 23.198, lat: 42.765 }
  const resolved = Object.freeze({ ...offer, resolution })
  assert.deepEqual(houseLocation(resolved)?.center, [23.198, 42.765])
  assert.deepEqual([resolved.lng, resolved.lat], [offer.lng, offer.lat])
})

test('a remote portal pin falls back to the area without assigning coordinates to the listing', () => {
  for (const [lng, lat] of [
    [23.29656, 42.71098],
    [0, 0],
    [null, null],
  ]) {
    const offer = Object.freeze({ neighborhood: 'Гурмазово', lng, lat })
    assert.deepEqual(houseLocation(offer), {
      kind: 'area',
      name: 'Гурмазово',
      center: settlementPoint('Гурмазово').center,
    })
    assert.deepEqual([offer.lng, offer.lat], [lng, lat])
  }
})
