import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
register('./source-loader.mjs', import.meta.url);

const { default: http } = await import('../src/api/httpClient.ts');
const { useAdresLocationsLayer } = await import('../src/composables/useAdresLocationsLayer.ts');

const offer = { offer_id: 1, source: 'address', lat: 42.7, lng: 23.3 };
function snapshot(offers, { date = '2026-12-21', unplaced, version = date, ...extra } = {}) {
    return { offers, unplaced, clocks: { address: date }, observed_at: date, version, ...extra };
}
function response(view, data, status = 200) {
    return new Response(JSON.stringify(data), { status, headers: { 'X-Market-View': view } });
}
function params(path) {
    return new URL(path, 'http://localhost').searchParams;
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
        off() {},
        getZoom: () => 15,
        getBounds: () => ({ getWest: () => 23.28, getEast: () => 23.35, getSouth: () => 42.68, getNorth: () => 42.73 }),
    };
}

test('retains the last good sales pins, keeps market caches separate, and ignores a replaced request', async t => {
    let calls = 0;
    let pending;
    const rental = { ...offer, offer_id: 2 };
    t.mock.method(http, 'get', (path, signal) => {
        assert.equal(params(path).get('view'), 'viewport');
        assert.equal(params(path).has('bounds'), true);
        if (path.startsWith('/api/rental-offers')) return Promise.resolve(response('viewport', snapshot([rental])));
        calls++;
        if (calls === 1) return Promise.resolve(response('viewport', snapshot([offer])));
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
    pending.resolve(response('viewport', snapshot([])));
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
    t.mock.method(http, 'get', (path) => {
        const query = params(path);
        const view = query.get('view');
        calls.push(view);
        if (view === 'detail' && deny) return Promise.resolve(response(view, {}, 403));
        if (view === 'no-pin') return Promise.resolve(response(view, snapshot([withoutPin], { date })));
        if (view === 'detail') {
            assert.equal(query.get('offer'), '1');
            assert.equal(query.get('offer_source'), 'address');
            return Promise.resolve(response(view, snapshot([{ ...offer, history: [{ price_eur: 200000 }] }], { date })));
        }
        return Promise.resolve(response(view, snapshot([offer], { date, unplaced: 1 })));
    });
    const layer = useAdresLocationsLayer();
    const map = stubMap();
    await layer.toggleAdresLocations(map, true);
    assert.deepEqual(calls, ['viewport']);
    assert.equal(layer.unplacedCount.value, 1);
    assert.equal(layer.extra.value['no-pin'], undefined);
    await layer.loadExtra('no-pin');
    await layer.loadHistory(offer);
    assert.deepEqual(layer.unplaced.value, [withoutPin]);
    assert.equal(layer.offerHistories.value.size, 1);

    date = '2026-12-22';
    await layer.refresh(map, true);
    assert.equal(layer.extra.value['no-pin'], undefined);
    assert.equal(layer.offerHistories.value.size, 0);
    assert.deepEqual(layer.listings.value, [offer]);

    deny = true;
    await layer.loadHistory(offer);
    assert.equal(layer.failed.value, true);
    assert.deepEqual(layer.listings.value, []);
    assert.deepEqual(layer.unplaced.value, []);
});
