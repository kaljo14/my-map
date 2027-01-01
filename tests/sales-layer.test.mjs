import { register } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPropertyExpression, latest, validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { effectScope, nextTick, reactive, shallowRef } from 'vue';
register('./source-loader.mjs', import.meta.url);
const { lang } = await import('../src/language.ts');
lang.value = 'en';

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
        layers, sources, visibility, isStyleLoaded: () => true,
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

test('the full map opens on sales and restores explicit and older rental links', async t => {
    const route = reactive({ name: 'map', query: {} });
    const router = { replace({ query }) { route.query = query; } };
    t.mock.module('vue-router', { namedExports: { useRoute: () => route, useRouter: () => router } });
    const { useMapLink } = await import('../src/composables/useMapLink.ts');
    const requests = [];
    t.mock.method(http, 'get', async path => {
        requests.push(path.split('?')[0]);
        return response('viewport', snapshot([]));
    });
    for (const [query, expected] of [
        [{}, 'sale'],
        [{ market: 'rent' }, 'rent'],
        [{ pick: '23.3,42.7,address:1' }, 'rent'],
        [{ market: 'off' }, 'off'],
        [{ market: 'off', layers: 'TreeCover,Destinations,ManualRetail', age: 'seniorPct', hour: '8', geometry: 'areas',
            business: 'food', places: 'gym,grocery store', poi: 'retail', chains: 'lidl', sport: 'fitness', cluster: 'off',
            pins: '[[23.3,42.7],[23.4,42.6]]', compare: '1' }, 'off'],
    ]) {
        route.query = query;
        requests.length = 0;
        const map = { ...stubMap(), getCenter: () => ({ lng: 23.3, lat: 42.7 }) };
        const scope = effectScope();
        try {
            const layer = scope.run(() => reactive(useAdresLocationsLayer()));
            const hidden = new Proxy({}, { get: () => false });
            const store = new Proxy({
                mapInstance: map,
                adresLocations: layer,
                intelligence: { enabled: new Set(), options: {}, focused: 0 },
                reference: { entries: [], enabled: {}, types: [] },
                osmPois: { showOsmPois: false, setCategory(key) { assert.equal(key, ''); } },
            }, { get: (obj, key) => obj[key] ?? hidden });
            const places = ['gym', 'grocery store'].map(category => ({ config: { category }, visible: true, selectedTagFilters: [] }));
            const link = scope.run(() => useMapLink(store, shallowRef(false), places, assert.fail, shallowRef(true), shallowRef({})));
            await link.restoreMapLink(map, Promise.resolve());
            await nextTick();
            assert.equal(route.query.market, expected);
            for (const key of ['layers', 'age', 'hour', 'geometry', 'business', 'poi', 'places', 'chains', 'sport', 'cluster', 'pins', 'compare']) {
                assert.equal(route.query[key], undefined, key + ' should stay out of a regular map link');
            }
            assert.equal(layer.showAdresLocations, expected !== 'off');
            const endpoint = expected === 'rent' ? '/api/rental-offers' : '/api/sale-offers';
            assert.deepEqual(requests, expected === 'off' ? [] : [endpoint]);
        } finally { scope.stop(); }
    }
});

test('full map renders listing circles and cluster counts for rentals and sales', async t => {
    const clusters = [{ lat: 42.71, lng: 23.31, count: 125 }];
    const samePin = { ...offer, offer_id: 2 };
    const otherPin = { ...offer, offer_id: 3, lat: 42.69 };
    t.mock.method(http, 'get', () =>
        Promise.resolve(response('viewport', snapshot([offer, samePin, otherPin], { clusters }))));
    const map = stubMap();
    const layer = useAdresLocationsLayer();

    for (const buying of [false, true]) {
        await layer.toggleAdresLocations(map, buying);
        const source = map.sources.get('adres-locations');
        const style = {
            version: 8,
            sources: Object.fromEntries([...map.sources].map(([id, source]) => [id, { type: 'geojson', data: source.data }])),
            layers: [...map.layers.values()],
        };
        assert.deepEqual(validateStyleMin(style).map(error => error.message), []);
        assert.equal(map.visibility.get('adres-locations-circle'), 'visible');
        assert.equal(map.visibility.get('adres-locations-count'), 'visible');
        const labelSource = map.layers.get('adres-locations-count').source;
        assert.notEqual(labelSource, map.layers.get('adres-locations-circle').source);
        const labels = map.sources.get(labelSource).data.features;
        assert.deepEqual(labels.map(f => f.properties), [{ count: 2, aggregate: false }, { count: 125, aggregate: true }]);
        assert.deepEqual(labels.map(f => f.geometry), [source.data.features[0].geometry, source.data.features[2].geometry]);

        const circles = map.layers.get('adres-locations-circle');
        const radius = createPropertyExpression(circles.paint['circle-radius'], 'layers[0].paint.circle-radius', latest.paint_circle['circle-radius']);
        assert.equal(radius.result, 'success');
        const [group, single, cluster] = source.data.features;
        assert.equal(group.properties.count, 2);
        assert.deepEqual(cluster.properties, { count: 125, aggregate: true });
        const size = (zoom, feature) => radius.value.evaluateWithoutErrorHandling({ zoom }, feature);
        assert.ok(size(18, single) > size(10, single));
        assert.ok(size(14, group) > size(14, single));
        assert.ok(size(10, cluster) > size(10, group));
    }
});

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

test('Changes preserves repeated price events, exact snapshots and neutral updates across overlapping pages', async t => {
    const { eventType, snapshotPrice, changeLabel } = await import('../src/api/monitor.ts');
    const before = { area_sqm: '40', price_eur: '1000', vat: 'included', period: 'month' };
    const after = { ...before, price_eur: '900' };
    const cut = { ...offer, id: '1', at: '2026-04-04T15:00:00Z', kind: 'price_changed', before, after };
    const rise = { ...cut, id: '2', at: '2026-04-05T15:00:00Z', before: after, after: before };
    const neutral = { ...cut, id: '3', after: { ...after, period: 'total' } };
    t.mock.method(http, 'get', async path => {
        const query = params(path);
        const view = query.get('view');
        if (view === 'detail') return response(view, snapshot([{ ...offer, history: [{ price_eur: 1200 }] }]));
        if (view === 'activity') {
            assert.equal(query.get('kind'), 'price_changes');
            if (query.has('after_id')) return response(view, snapshot([offer], { events: [rise, cut] }));
            return response(view, snapshot([offer], { events: [neutral, rise], next_event: { after_id: '2' } }));
        }
        return response(view, snapshot([offer]));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(stubMap());
    await layer.loadExtra('activity');
    await layer.loadExtra('activity', true);
    await layer.loadHistory(offer);
    const events = layer.changes.value.map(row => row.event);
    assert.deepEqual(events, [neutral, rise, cut]);
    assert.deepEqual(events.map(eventType), ['price_changed', 'increase', 'cut']);
    assert.equal(changeLabel(events[0]), '');
    assert.equal(changeLabel(events[2]), '−€100 · −10.0%');
    assert.equal(snapshotPrice(events[2].after, false), '€900/mo');
    assert.equal(snapshotPrice({ price_usd: 900 }, true), '$900');
});

test('filter switches cancel old activity and pass district and price cut filters before pagination', async t => {
    const { nextTick } = await import('vue');
    let pending;
    const queries = [];
    t.mock.method(http, 'get', (path, signal) => {
        const query = params(path);
        const view = query.get('view');
        if (view === 'activity' && !query.has('percent')) {
            return new Promise(resolve => { pending = { resolve, signal }; });
        }
        queries.push(query);
        return Promise.resolve(response(view, snapshot([])));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(stubMap());
    const blocked = layer.loadExtra('activity');
    layer.minimumCut.value = '5';
    await nextTick();
    assert.equal(pending.signal.aborted, true);
    await layer.loadExtra('activity');
    assert.equal(queries.at(-1).get('kind'), 'cut');
    assert.equal(queries.at(-1).get('percent'), '5');
    pending.resolve(response('activity', snapshot([offer])));
    await blocked;
    assert.deepEqual(layer.extra.value.activity.offers, []);
    layer.districtSearch.value = 'Лозенец';
    await nextTick();
    await layer.loadExtra('no-pin');
    assert.equal(queries.at(-1).get('query'), 'Лозенец');
    assert.equal(queries.at(-1).has('percent'), false);
});

test('grouped ads with the same external ID load independently and reject missing details', async t => {
    const pending = new Map();
    t.mock.method(http, 'get', (path, signal) => {
        const source = params(path).get('offer_source');
        return new Promise(resolve => pending.set(source, { resolve, signal }));
    });
    const layer = useAdresLocationsLayer();
    const ads = [offer, { ...offer, source: 'imoti' }, { ...offer, source: 'imot' }];
    const requests = ads.map(layer.loadHistory);
    for (const [i, ad] of ads.entries()) {
        const { resolve, signal } = pending.get(ad.source);
        assert.equal(signal.aborted, false);
        resolve(response('detail', snapshot(i === 2 ? [] : [{ ...ad, history: [{ price_eur: 500 + i }] }])));
    }
    await Promise.all(requests);
    assert.equal(layer.offerHistories.value.get('imoti:1')[0].price_eur, 501);
    assert.equal(layer.offerHistories.value.get('address:1')[0].price_eur, 500);
    assert.equal(layer.historyError.has('imot:1'), true);
});

test('sale building review survives a viewport change without changing original pins or leaking to rentals', async t => {
    const layer = useAdresLocationsLayer();
    const map = stubMap();
    t.mock.method(http, 'get', async () => response('viewport', snapshot([offer])));
    const unplaced = { ...offer, offer_id: 8, lat: null, lng: null,
        resolution: { status: 'unlocated', version: 'v', candidates: [] } };
    await layer.toggleAdresLocations(map, true);
    layer.inspect(unplaced);
    assert.deepEqual(layer.currentOffer.value, unplaced);
    await layer.refresh(map, true);
    assert.deepEqual(layer.currentOffer.value, unplaced);
    assert.deepEqual(layer.listings.value, [offer]);
    await layer.toggleAdresLocations(map, false);
    assert.equal(layer.currentOffer.value, undefined);
});

test('personal sale choices are account and listing scoped, never a unit match, and expire on new evidence', async () => {
    const { saleChoice, saleChoiceKey } = await import('../src/api/saleChoice.ts');
    const ad = { ...offer, lifecycle: 'active', resolution: { version: 'v', fingerprint: 'a', status: 'needs_review' } };
    const saved = JSON.stringify({ version: 'v', fingerprint: 'a', id: '1.2.3.4' });
    assert.equal(saleChoice(ad, saved), '1.2.3.4');
    assert.equal(saleChoice(ad, saved.replace('1.2.3.4', '1.2.3.4.5')), undefined);
    assert.notEqual(saleChoiceKey('a', ad), saleChoiceKey('b', ad));
    assert.notEqual(saleChoiceKey('a', ad), saleChoiceKey('a', { ...ad, source: 'imoti' }));
    assert.equal(saleChoice({ ...ad, lifecycle: 'withdrawn' }, saved), undefined);
    for (const change of [{ fingerprint: 'b' }, { version: 'v2' }, { status: 'land' }]) {
        assert.equal(saleChoice({ ...ad, resolution: { ...ad.resolution, ...change } }, saved), undefined);
    }
    assert.equal(ad.resolution.building_id, undefined);
});

test('market categories normalize large Sofia apartment comparables consistently', async () => {
    const { category } = await import('../src/api/adresLocations.ts');
    for (const property_type of ['Многостаен', 'Многостаен апартамент', 'Large apartments'])
        assert.equal(category({ property_type }), 'Large apartment');
    for (const property_type of ['Четиристаен апартамент', '3-bedroom apartments'])
        assert.equal(category({ property_type }), '3-bedroom apartment');
});

test('No pin keeps suppressed viewport offers discoverable without duplicating matches or mapping them', async t => {
    const { nextTick } = await import('vue');
    const hidden = { ...offer, lat: 41, lng: 24, property_type: 'Офис', neighborhood: 'Център' };
    const unplaced = { ...offer, offer_id: 8, lat: null, lng: null, neighborhood: 'Изток' };
    t.mock.method(http, 'get', async path => {
        const query = params(path);
        const view = query.get('view');
        return response(view, snapshot(view === 'viewport' ? [hidden] : query.has('query') ? [] : [unplaced]));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(stubMap(), true);
    await layer.loadExtra('no-pin');
    assert.equal(layer.listings.value.length, 0);
    assert.deepEqual(layer.unplaced.value.map(o => o.offer_id), [1, 8]);
    assert.equal(layer.unplaced.value[0].lat, null);
    assert.equal(layer.matchInventory.value.length, 2);
    layer.districtSearch.value = 'център';
    await nextTick();
    await layer.loadExtra('no-pin');
    assert.deepEqual(layer.unplaced.value.map(o => o.offer_id), [1]);
    layer.districtSearch.value = 'other';
    await nextTick();
    await layer.loadExtra('no-pin');
    assert.equal(layer.unplaced.value.length, 0);
});

test('older cached viewports do not replace a newer market publication', async t => {
    let calls = 0;
    t.mock.method(http, 'get', async () => {
        calls++;
        return response('viewport', snapshot([offer], { version: calls === 1 ? 'A' : 'B' }));
    });
    const layer = useAdresLocationsLayer();
    const map = stubMap();
    await layer.toggleAdresLocations(map, true);
    layer.inspect(offer);
    map.getZoom = () => 10;
    await layer.refresh(map);
    assert.equal(layer.currentOffer.value, undefined);
    map.getZoom = () => 15;
    await layer.refresh(map);
    assert.equal(calls, 3);
    assert.equal(layer.publication.value, 'B');
});

test('switching between authenticated accounts without email resets sale reviews and history', async t => {
    const { nextTick } = await import('vue');
    const { syncAuthState } = await import('../src/services/auth.ts');
    t.mock.method(http, 'get', async path => response(params(path).get('view'), snapshot([offer])));
    syncAuthState(true, { id: 'alice' }, true);
    await nextTick();
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(stubMap(), true);
    layer.inspect(offer);
    await layer.loadHistory(offer);
    assert.equal(layer.offerHistories.value.size, 1);
    syncAuthState(true, { id: 'bob' }, true);
    await nextTick();
    assert.equal(layer.currentOffer.value, undefined);
    assert.equal(layer.offerHistories.value.size, 0);
    syncAuthState(false, null, false);
    await nextTick();
});

test('a malformed building choice cannot break review or match missing evidence', async () => {
    const { saleChoice } = await import('../src/api/saleChoice.ts');
    const ad = { ...offer, lifecycle: 'active', resolution: { version: 'v', fingerprint: 'a', status: 'needs_review' } };
    for (const raw of ['{', 'null', '[]', '""', '{"id":"1.2.3.4"}']) assert.equal(saleChoice(ad, raw), undefined);
    assert.equal(saleChoice({ ...ad, resolution: {} }, '{"id":"1.2.3.4"}'), undefined);
});

test('comparison pages require the same publication, terms and sample', async () => {
    const { sameComparison } = await import('../src/api/monitor.ts');
    const comparison = { district: 'Център', category: 'Office', area: 80, vat: 'unknown', rate: 2000, sample: 20, median: 2100, latest: '2026-04-04' };
    const page = { comparison, version: 'A' };
    assert(sameComparison(page, { ...page, comparison: { ...comparison } }));
    assert(!sameComparison(page, { ...page, version: 'B' }));
    assert(!sameComparison(page, { ...page, comparison: null }));
    for (const field of Object.keys(comparison)) {
        assert(!sameComparison(page, { ...page, comparison: { ...comparison, [field]: 'changed' } }), field);
    }
});

test('a late extra page cannot overwrite results after a new publication', async t => {
    let version = 'A';
    let pending;
    const map = stubMap();
    t.mock.method(http, 'get', (path, signal) => {
        const view = params(path).get('view');
        if (view === 'no-pin' && version === 'A') return new Promise(resolve => { pending = { resolve, signal }; });
        return Promise.resolve(response(view, snapshot([], { version })));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(map, true);
    const old = layer.loadExtra('no-pin');
    version = 'B';
    await layer.refresh(map, true);
    assert.equal(pending.signal.aborted, true);
    assert.equal(layer.extraLoading.value, undefined);
    await layer.loadExtra('no-pin');
    pending.resolve(response('no-pin', snapshot([offer], { version: 'A' })));
    await old;
    assert.equal(layer.extra.value['no-pin'].version, 'B');
    assert.deepEqual(layer.unplaced.value, []);
});

test('Sofia Oblast scopes every page and preserves only real regional pins', async t => {
    const { addressLink } = await import('../src/api/adresLocations.ts');
    const { nextTick } = await import('vue');
    const map = { ...stubMap(), getCenter: () => ({ toArray: () => [23.3, 42.7] }),
        fitBounds: t.mock.fn(), jumpTo: t.mock.fn() };
    const queries = [];
    const pin = { ...offer, lat: 42.25, lng: 24.05, neighborhood: 'Костинброд' };
    const noPin = { ...pin, source: 'imot', offer_id: 3, lat: null, lng: null };
    t.mock.method(http, 'get', async path => {
        const q = params(path);
        const view = q.get('view');
        queries.push(q);
        if (!q.has('region')) return response(view, snapshot([offer]));
        if (view === 'facets') return response(view, { areas: [{ neighborhood: 'Костинброд', count: 2 }] });
        if (view === 'inventory') return response(view, snapshot(q.has('after_offer') ? [noPin] : [pin],
            { next_offer: { after_source: 'address_oblast_sale', after_offer: '1' } }));
        if (view === 'no-pin' || view === 'detail') return response(view, snapshot([noPin]));
        return response(view, snapshot([pin, { ...offer, lat: 43.9 }], { active: 2, unplaced: 1 }));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(map, true, true);
    assert.equal(map.fitBounds.mock.callCount(), 1);
    assert.deepEqual(layer.listings.value, [pin]);
    assert.deepEqual(layer.settlements.value, [{ neighborhood: 'Костинброд', count: 2 }]);
    layer.filters.settlement = 'Костинброд';
    layer.filters.kind = 'Land';
    await nextTick();
    await layer.refresh(map);
    await layer.loadExtra('inventory');
    await layer.loadExtra('inventory', true);
    assert.deepEqual(layer.extra.value.inventory.offers, [pin, noPin]);
    await layer.loadExtra('no-pin');
    await layer.loadHistory(noPin);
    assert.ok(queries.every(q => q.get('region') === 'oblast'));
    assert.equal(queries.at(-1).get('view'), 'detail');
    assert.ok(queries.filter(q => q.has('type')).length >= 4);
    assert.ok(queries.filter(q => q.has('type')).every(q => q.get('settlement') === 'Костинброд'));
    await layer.setRegion(false);
    assert.equal(layer.extra.value.inventory, undefined);
    assert.equal(layer.offerHistories.value.size, 0);
    assert.equal(layer.filters.settlement, '');
    assert.equal(map.jumpTo.mock.callCount(), 1);
    assert.equal(queries.at(-1).has('region'), false);
    for (const url of [
        'https://www.imot.bg/obiava-1r179743250986764-prodava-partsel-oblast-sofiya-gr-kostinbrod',
        'https://imoti.bg/продажби/къща/софия-област/сгурмазово-123.htm',
        'https://www.bulgarianproperties.com/Houses_in_Bulgaria/AD123BG_House_for_sale_near_Sofia.html',
    ]) {
        assert.equal(addressLink(url), undefined);
        assert.equal(addressLink(url, true), url);
        assert.equal(addressLink(url.replace('.bg/', '.bg.invalid/').replace('.com/', '.com.invalid/'), true), undefined);
    }
});

test('city and regional house labels share one filter', async () => {
    const { category } = await import('../src/api/adresLocations.ts');
    for (const property_type of ['Къща', 'Къща/Вила', 'Вила', 'Етаж от къща', 'House', 'Houses', 'Villa'])
        assert.equal(category({ property_type }), 'Houses');
    assert.equal(category({ property_type: 'Парцел/Терен' }), 'Land');
});

test('city district filters the viewport and all extra pages, then resets on market switch', async t => {
    const { nextTick } = await import('vue');
    const map = stubMap();
    const seen = [];
    t.mock.method(http, 'get', async path => {
        const q = params(path);
        const view = q.get('view');
        seen.push(q);
        if (view === 'facets') return response(view, { types: ['House','къща',' КЪЩА '],
            areas: [{ neighborhood:'Лозенец', count:12 }] });
        return response(view, snapshot([]));
    });
    const layer = useAdresLocationsLayer();
    await layer.toggleAdresLocations(map, true);
    await layer.loadKinds();
    assert.deepEqual(layer.kinds.value, ['Houses']);
    assert.deepEqual(layer.districts.value, ['Лозенец']);
    layer.filters.district = 'Лозенец';
    await nextTick();
    await layer.refresh(map);
    for (const view of ['activity','archive','no-pin']) await layer.loadExtra(view);
    assert.ok(seen.slice(-4).every(q => q.get('district') === 'Лозенец'));
    await layer.toggleAdresLocations(map, false);
    assert.equal(layer.filters.district, '');
    assert.equal(seen.at(-1).has('district'), false);
});

test('manual retail starts hidden and toggles both exact and approximate pins', async (t) => {
    const { useRetailListingsLayer } = await import('../src/composables/useRetailListingsLayer.ts');
    const map = stubMap();
    const get = t.mock.method(http, 'get', async () => Response.json([]));
    const residential = useRetailListingsLayer(false);
    await residential.toggleRetailListings(map);
    assert.equal(residential.showRetailListings.value, false);
    const retail = useRetailListingsLayer(true);
    assert.equal(retail.showRetailListings.value, false);
    assert.equal(get.mock.callCount(), 0);

    for (const visibility of ['visible', 'none']) {
        await retail.toggleRetailListings(map);
        assert.equal(map.visibility.get('retail-listings-exact'), visibility);
        assert.equal(map.visibility.get('retail-listings-approx'), visibility);
    }
    assert.equal(get.mock.callCount(), 1);
});

test('manual retail ignores hidden responses and retries failed refreshes without stale pins', async t => {
    const { useRetailListingsLayer } = await import('../src/composables/useRetailListingsLayer.ts');
    const map = stubMap();
    const retail = useRetailListingsLayer(true);
    const item = { id: 'later', title: 'Shop', lat: 42.7, lng: 23.3, is_exact: true };
    const pending = [];
    t.mock.method(http, 'get', () => new Promise(resolve => pending.push(resolve)));
    const older = retail.toggleRetailListings(map);
    assert.equal(retail.loading.value, true);
    await retail.toggleRetailListings(map);
    const newer = retail.toggleRetailListings(map);
    pending[1](Response.json([item, { ...item, lng: null }]));
    await newer;
    pending[0](Response.json([{ ...item, id: 'older' }]));
    await older;
    assert.deepEqual(retail.listings.value, [item]);
    const failed = retail.refresh(map);
    assert.equal(map.visibility.get('retail-listings-exact'), 'none');
    pending[2](new Response(null, { status: 503 }));
    await failed;
    assert.equal(retail.failed.value, true);
    assert.equal(retail.loading.value, false);
    assert.deepEqual(retail.listings.value, []);
    const retry = retail.refresh(map);
    pending[3](Response.json([]));
    await retry;
    assert.equal(retail.failed.value, false);
    assert.equal(map.getSource('retail-listings').data.features.length, 0);
});

test('overview regional sales filter in place, keep unpinned offers and page within the settlement', async t => {
    const { effectScope, nextTick } = await import('vue');
    const { useRegionalSales } = await import('../src/components/monitor/useRegionalSales.ts');
    const scope = effectScope();
    t.after(() => scope.stop());
    const calls = [];
    let pending;
    const settlement = 'Костинброд';
    const unpinned = { ...offer, lat: null, lng: null, neighborhood: settlement, property_type: 'Land' };
    t.mock.method(http, 'get', async (path, signal) => {
        const q = params(path);
        calls.push(q);
        assert.ok(path.startsWith('/api/sale-offers?'));
        if (q.get('view') === 'facets') return response('facets', { areas: [{ neighborhood: settlement, count: 2 }] });
        if (!q.has('type')) return new Promise(resolve => { pending = { resolve, signal }; });
        if (q.has('after_offer')) return response('inventory', snapshot([{ ...unpinned, offer_id: 2 }]));
        return response('inventory', snapshot([unpinned], { next_offer: { after_source: 'address_oblast_sale', after_offer: '1' } }));
    });
    const sales = scope.run(useRegionalSales);
    sales.type.value = 'Land';
    sales.settlement.value = settlement;
    await nextTick();
    assert.ok(pending.signal.aborted);
    pending.resolve(response('inventory', snapshot([offer])));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sales.settlements.value[0].neighborhood, settlement);
    assert.deepEqual(sales.page.value.offers, [unpinned]);
    sales.loadMore();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sales.page.value.offers.length, 2);
    assert.ok(calls.every(q => q.get('region') === 'oblast' && !q.has('bounds') && !q.has('district')));
    assert.equal(calls.at(-1).get('type'), 'Land');
    assert.equal(calls.at(-1).get('settlement'), settlement);
    sales.type.value = 'Houses';
    await nextTick();
    assert.equal(calls.at(-1).get('type'), 'Houses');
    assert.equal(calls.at(-1).has('after_offer'), false);
});

test('house market scopes inventory, activity, analytics and private requests independently of city filters', async t => {
    const { monitorParams } = await import('../src/api/monitorLink.ts');
    const { defaults, fetchMarketPage, watchFilters } = await import('../src/api/monitor.ts');
    const filters = { ...defaults(), type: 'Shop', district: 'Център', max: '200000', polygon: [[22,42],[23,42],[23,43]] };
    const scope = { region: 'oblast', type: 'Houses' };
    const local = { ...scope, max: '200000', settlement: 'Своге' };
    const house = { ...offer, property_type: 'Къща', neighborhood: 'Своге', lat: 42.96 };
    const requests = [];
    t.mock.method(http, 'get', async path => {
        assert.ok(path.startsWith('/api/sale-offers?'));
        const q = params(path);
        requests.push(Object.fromEntries(q));
        return response(q.get('view'), snapshot([house]));
    });
    t.mock.method(http, 'post', async (path, body) => {
        assert.equal(path, '/api/sale-offers');
        requests.push(body);
        return response(body.view, snapshot([house]));
    });

    for (const view of ['facets', 'version', 'detail', 'inventory', 'summary', 'activity', 'analytics']) {
        const independent = ['facets', 'version', 'detail'].includes(view);
        const q = independent ? monitorParams('houses') : monitorParams('houses', filters, 'Своге');
        const result = await fetchMarketPage(true, view, q);
        assert.deepEqual(requests.at(-1), { ...(independent ? scope : local), view });
        assert.equal(result.offers[0].lat, house.lat);
    }
    const alerts = monitorParams('houses');
    watchFilters(alerts, ['address:1'], []);
    await fetchMarketPage(true, 'activity', alerts);
    assert.deepEqual(requests.at(-1), { ...scope, view: 'activity', stars: '["address:1"]', searches: '[]' });
    assert.deepEqual(Object.fromEntries(monitorParams('houses', defaults(), 'all')), scope);
    for (const city of ['sale', 'rent']) {
        const q = monitorParams(city, filters);
        assert.equal(q.get('type'), 'Shop');
        assert.equal(q.get('district'), 'Център');
        assert.equal(q.has('region'), false);
    }
});
