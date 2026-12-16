import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);
const { fetchBuildings, mergeBuildings, parseFeatures } = await import('../local/liveCadastre.ts');
const { cadastreProxy } = await import('../local/cadastreProxy.ts');
const box = [23.31, 42.68, 23.33, 42.7];
const id = '68134.22.333.1';
const geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [23.32, 42.69],
      [23.321, 42.69],
      [23.321, 42.691],
      [23.32, 42.69],
    ],
  ],
};
function collection(properties) {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry, properties }] };
}
test('viewport requests use the fixed HTTPS layer and drop unrelated fields', async () => {
  let url, options;
  const result = await fetchBuildings(box, new AbortController().signal, async (path, opts) => {
    url = path;
    options = opts;
    return Response.json(
      collection({ inspireId_localId: 'BG.BU.' + id, numberOfFloorsAboveGround: 6, unrelated: 'ignored' }),
    );
  });
  const [route, proxy] = Object.entries(cadastreProxy).find(([key]) => new RegExp(key).test(url));
  assert.match(route, /agcc/);
  const target = new URL(proxy.rewrite(url), proxy.target);
  assert.equal(target.host, 'inspire.cadastre.bg');
  assert.equal(target.pathname, '/arcgis/rest/services/Building/MapServer/0/query');
  assert.deepEqual(target.searchParams.get('geometry').split(',').map(Number), box);
  assert.equal(target.searchParams.get('outSR'), '4326');
  assert.equal(options.credentials, 'omit');
  assert.equal(result.features[0].properties.building_id, id);
  assert.equal(result.features[0].properties.floors, 6);
  assert.equal(result.features[0].properties.unrelated, undefined);
});
test('ArcGIS error falls back to public CadBaseMap, with exact ID join and truncation warning', async () => {
  const result = await fetchBuildings(box, new AbortController().signal, async (url) => {
    if (url.includes('agcc')) return Response.json({ error: { code: 500 } });
    return Response.json({
      ...collection({ UPI: id, NmbFloors: 3, nmbobjects: 10, CadArea: 112 }),
      exceededTransferLimit: true,
    });
  });
  assert.equal(result.partial, true);
  const units = [{ id: id + '.2', kind: 'retail' }];
  const merged = mergeBuildings(collection({ building_id: id, units }), result);
  assert.equal(merged.features.length, 1);
  assert.deepEqual(merged.features[0].properties, {
    building_id: id,
    units,
    source: 'API',
    floors: 3,
    objectCount: 10,
    footprintArea: 112,
  });
  const other = mergeBuildings(collection({ building_id: id + '1', units }), result);
  assert.equal(other.features.length, 2);
  assert.equal(other.features[1].properties.units, undefined);
});
test('rejects unit IDs, object numbers and non-geographic coordinates', () => {
  for (const field of [id + '.5', 12345, '22.333.1'])
    assert.throws(() => parseFeatures(collection({ localid: field }), 'AGCC'));
  const bad = structuredClone(collection({ localid: id }));
  bad.features[0].geometry.coordinates[0][1] = [2312411, 324324];
  assert.throws(() => parseFeatures(bad, 'AGCC'));
});
test('cancelled requests do not start a fallback and oversized bounds do not query upstream', async () => {
  let calls = 0;
  const c = new AbortController();
  const request = async () => {
    calls++;
    c.abort();
    throw Error('cancelled');
  };
  await assert.rejects(fetchBuildings([23, 42, 24, 43], c.signal, request), /Zoom/);
  await assert.rejects(fetchBuildings(box, c.signal, request), { name: 'AbortError' });
  assert.equal(calls, 1);
});
test('service outage differs from a valid empty area', async () => {
  const signal = new AbortController().signal;
  await assert.rejects(
    fetchBuildings(box, signal, async () => new Response(null, { status: 503 })),
    /unavailable/,
  );
  assert.equal(
    (
      await fetchBuildings(box, signal, async () =>
        Response.json({ type: 'FeatureCollection', features: [] }),
      )
    ).features.length,
    0,
  );
});
