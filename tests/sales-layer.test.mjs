import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);

const { default: api, ListingsRequestError } = await import('../src/api/adresLocations.ts');
const { useAdresLocationsLayer } = await import('../src/composables/useAdresLocationsLayer.ts');

const offer = { offer_id: 1, source: 'address', lat: 42.7, lng: 23.3 };
function snapshot(offers, { complete = false, date = '2026-12-21', unplaced } = {}) {
    return { offers, complete, unplaced, archive: [], clocks: { address: date }, observed_at: date };
}

function stubMap() {
    const layers = new Map();
    const sources = new Map();
    const visibility = new Map();
    return {
        sources, visibility, isStyleLoaded: () => true,
        getSource: id => sources.get(id),
        addSource(id, source) {
            sources.set(id, { ...source, setData(data) { this.data = data; } });
        },
        getLayer: id => layers.get(id),
        addLayer(layer) { layers.set(layer.id, layer); },
        setLayoutProperty(id, _, value) { visibility.set(id, value); },
        on() {},
    };
}

test('retains the last good sales pins, keeps market caches separate, and ignores a replaced request', async t => {
    let calls = 0;
    let pending;
    const rental = { ...offer, offer_id: 2 };
    t.mock.method(api, 'current', (sale, signal) => {
        if (!sale) return Promise.resolve(snapshot([rental], { complete: true }));
        calls++;
        if (calls === 1) return Promise.resolve(snapshot([offer]));
        if (calls === 2) return Promise.reject(new Error('temporary outage'));
        return new Promise(resolve => { pending = { resolve, signal }; });
    });
    const map = stubMap();
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(map, true);
    assert.deepEqual(layer.listings.value, [offer]);
    await layer.refresh(map, true);
    assert.equal(layer.failed.value, true);
    assert.equal(map.sources.get('adres-locations').data.features.length, 1);

    const blocked = layer.refresh(map, true);
    await layer.toggleAdresLocations(map, false);
    assert.equal(pending.signal.aborted, true);
    pending.resolve(snapshot([]));
    await blocked;
    assert.deepEqual(layer.listings.value, [rental]);

    await layer.toggleAdresLocations(map, true);
    assert.equal(calls, 3);
    assert.deepEqual(layer.listings.value, [offer]);
    assert.equal(map.visibility.get('adres-locations-circle'), 'visible');
});

test('loads extra sales data on demand and drops it on new publication or access denial', async t => {
    let date = '2026-12-21';
    let deny = false;
    const withoutPin = { ...offer, offer_id: 3, lat: null, lng: null };
    const calls = [];
    t.mock.method(api, 'current', (_sale, _signal, view = 'map') => {
        calls.push(view);
        if (view === 'full' && deny) return Promise.reject(new ListingsRequestError(403));
        return Promise.resolve(snapshot(view === 'unplaced' ? [withoutPin] : [offer], {
            date, complete: view === 'full', unplaced: view === 'map' ? 1 : undefined,
        }));
    });
    const layer = useAdresLocationsLayer();
    const map = stubMap();
    await layer.toggleAdresLocations(map, true);
    assert.deepEqual(calls, ['map']);
    assert.equal(layer.unplacedCount.value, 1);
    assert.equal(layer.unplacedReady.value, false);
    await layer.loadUnplaced();
    await layer.loadDetails();
    assert.deepEqual(layer.unplaced.value, [withoutPin]);
    assert.equal(layer.detailsReady.value, true);

    date = '2026-12-22';
    await layer.refresh(map, true);
    assert.equal(layer.unplacedReady.value, false);
    assert.equal(layer.detailsReady.value, false);
    assert.deepEqual(layer.listings.value, [offer]);

    deny = true;
    await layer.loadDetails();
    assert.equal(layer.failed.value, true);
    assert.deepEqual(layer.listings.value, []);
    assert.deepEqual(layer.unplaced.value, []);
});
