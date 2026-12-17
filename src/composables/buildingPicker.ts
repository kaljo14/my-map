import type { Map as LibreMap, GeoJSONSource, Point } from 'maplibre-gl';
import type { CadastralBuilding, CadastralBuildingKey, CadastralFootprints } from '@/api/cadastre';

export type Location = { lat: number; lng: number };

export function distance(a: Location, b: Location) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) * rad) / 2);
  return Math.hypot(x, b.lat - a.lat) * rad * 6371000;
}

// A vector-tile feature can group unrelated buildings into one MultiPolygon.
// Resolve a single part by containment rather than filtering the whole layer by ID.
function contains(ring: GeoJSON.Position[], { lng, lat }: Location) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!,
      b = ring[i]!;
    const ax = a[0]!,
      ay = a[1]!,
      bx = b[0]!,
      by = b[1]!;
    const cross = (lng - ax) * (by - ay) - (lat - ay) * (bx - ax);
    if (
      cross === 0 &&
      lng >= Math.min(ax, bx) &&
      lng <= Math.max(ax, bx) &&
      lat >= Math.min(ay, by) &&
      lat <= Math.max(ay, by)
    )
      return true;
    if (ay > lat !== by > lat && lng < ax + ((lat - ay) * (bx - ax)) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function footprint(geometry: GeoJSON.Geometry, location: Location): GeoJSON.Polygon | undefined {
  const parts =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  for (const rings of parts) {
    if (rings[0] && contains(rings[0], location) && !rings.slice(1).some((ring) => contains(ring, location)))
      return { type: 'Polygon', coordinates: rings };
  }
}
type Hit = { geometry: GeoJSON.Polygon; cadastre: CadastralBuildingKey };

const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
export const minimumZoom = 16;

const pickingMaps = new WeakSet<LibreMap>();
export function pickingBuilding(map: LibreMap) {
  return pickingMaps.has(map);
}

export function createPicker(map: LibreMap) {
  const layers: string[] = [];
  const sources: string[] = [];
  // Suppress the basemap's own footprints while the cadastral overlay is active.
  const hiddenBuildings = map
    .getStyle()
    .layers.filter(
      (layer) =>
        'source-layer' in layer && layer['source-layer'] === 'building' && layer.layout?.visibility !== 'none',
    );
  for (const layer of hiddenBuildings) map.setLayoutProperty(layer.id, 'visibility', 'none');

  // Keep the picker overlay independent of light/dark style replacement.
  const accent =
    typeof document === 'undefined'
      ? '#d97757'
      : getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() || '#d97757';
  map.addSource('picker-district', { type: 'geojson', data: empty });
  sources.push('picker-district');
  map.addLayer({
    id: 'picker-district',
    source: 'picker-district',
    type: 'fill',
    paint: { 'fill-color': '#eea321', 'fill-opacity': 0.12 },
  });
  map.addLayer({
    id: 'picker-district-edge',
    source: 'picker-district',
    type: 'line',
    paint: { 'line-color': '#d18a18', 'line-dasharray': [3, 2], 'line-width': 2 },
  });
  layers.push('picker-district', 'picker-district-edge');
  function district(value: GeoJSON.FeatureCollection = empty) {
    data('picker-district', value);
  }
  map.addSource('picker-cadastre', { type: 'geojson', data: empty });
  sources.push('picker-cadastre');
  map.addLayer({
    id: 'picker-cadastre',
    source: 'picker-cadastre',
    type: 'fill',
    minzoom: minimumZoom,
    paint: { 'fill-color': '#3f9892', 'fill-opacity': 0.3, 'fill-outline-color': '#3f9892' },
  });
  layers.push('picker-cadastre');
  map.addLayer({
    id: 'picker-candidates',
    source: 'picker-cadastre',
    type: 'line',
    minzoom: minimumZoom,
    filter: ['==', ['get', 'building_id'], ''],
    paint: { 'line-color': '#eea321', 'line-width': 3, 'line-dasharray': [2, 1] },
  });
  layers.push('picker-candidates');
  function highlightCandidates(ids: string[]) {
    map.setFilter('picker-candidates', ['in', ['get', 'building_id'], ['literal', ids]]);
  }
  for (const id of ['picker-focus', 'picker-hover', 'picker-area']) {
    map.addSource(id, { type: 'geojson', data: empty });
    sources.push(id);
  }
  function data(id: string, value: GeoJSON.GeoJSON) {
    map.getSource<GeoJSONSource>(id)?.setData(value);
  }
  map.addLayer({
    id: 'picker-area',
    source: 'picker-area',
    type: 'line',
    paint: { 'line-color': accent, 'line-width': 2, 'line-dasharray': [3, 2] },
  });
  map.addLayer({
    id: 'picker-focus',
    source: 'picker-focus',
    type: 'fill',
    paint: { 'fill-color': accent, 'fill-opacity': 0.3, 'fill-outline-color': '#c86843' },
  });
  for (const [source, color] of [
    ['picker-hover', '#efad95'],
    ['picker-focus', accent],
  ] as const) {
    const id = source + '-line';
    map.addLayer({
      id,
      source,
      type: 'line',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'line-color': color, 'line-width': 3 },
    });
    layers.push(id);
  }
  map.addLayer({
    id: 'picker-dot',
    source: 'picker-focus',
    type: 'circle',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-color': '#c86843',
      'circle-radius': 6,
      'circle-stroke-width': 2,
      'circle-stroke-color': '#f5f0e8',
    },
  });
  layers.push('picker-area', 'picker-focus', 'picker-dot');

  map.addSource('picker-floor', { type: 'geojson', data: empty, tolerance: 0 });
  sources.push('picker-floor');
  map.addLayer({
    id: 'picker-floor',
    source: 'picker-floor',
    type: 'fill',
    paint: {
      'fill-color': [
        'case',
        ['get', 'selected'],
        accent,
        ['boolean', ['get', 'rented'], false],
        '#753ec7',
        '#087e85',
      ],
      'fill-opacity': ['case', ['get', 'selected'], 0.9, 0.55],
      'fill-outline-color': '#ffffff',
    },
  });
  map.addLayer({
    id: 'picker-floor-borders',
    source: 'picker-floor',
    type: 'line',
    paint: { 'line-color': '#fff3de', 'line-width': 1.6 },
  });
  layers.push('picker-floor', 'picker-floor-borders');
  function showFloor(features: GeoJSON.Feature[] = []) {
    data('picker-floor', { type: 'FeatureCollection', features });
  }

  let selectedShape: GeoJSON.Polygon | undefined;
  let selectedCadastre: CadastralBuildingKey | undefined;
  let cadastralFootprints = new Map<string, CadastralFootprints['features'][number]>();
  function setCadastre(collection?: CadastralFootprints) {
    cadastralFootprints = new Map(collection?.features.map((f) => [f.properties.building_id, f]));
    data('picker-cadastre', collection ?? empty);
  }

  function hit(point: Point, location?: Location): Hit | undefined {
    if (map.getZoom() < minimumZoom) return;
    const at = location ?? map.unproject(point);
    if (cadastralFootprints.size && map.getLayer('picker-cadastre')) {
      for (const rendered of map.queryRenderedFeatures(point, { layers: ['picker-cadastre'] })) {
        const building = cadastralFootprints.get(rendered.properties.building_id);
        if (!building || building.properties.version !== rendered.properties.version) continue;
        const geometry = footprint(building.geometry, at);
        if (geometry) return { geometry, cadastre: building.properties };
      }
    }
  }

  let hoverKey: string | undefined;
  function outline(feature?: Hit) {
    const key = feature && JSON.stringify(feature.geometry.coordinates);
    if (key === hoverKey) return;
    hoverKey = key;
    data('picker-hover', feature?.geometry ?? empty);
  }
  function select(point: Point, location: Location): Location | undefined {
    return focusFeature(hit(point, location), location);
  }
  function openBuilding(building: CadastralBuilding, location: Location) {
    const geometry = footprint(building.geometry, location);
    if (!geometry) return;
    return focusFeature(
      { geometry, cadastre: { building_id: building.building_id, version: building.version } },
      location,
    );
  }
  function focusFeature(feature: Hit | undefined, location: Location) {
    selectedShape = feature?.geometry;
    selectedCadastre = feature?.cadastre;
    outline();
    data('picker-area', empty);
    if (!feature) {
      data('picker-focus', empty);
      return;
    }
    data('picker-focus', {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: feature.geometry },
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [location.lng, location.lat] },
        },
      ],
    });
    return { lat: location.lat, lng: location.lng };
  }
  function area(center?: Location) {
    if (!center) return data('picker-area', empty);
    const degrees = ((1000 / 6371000) * 180) / Math.PI;
    const coordinates = Array.from({ length: 97 }, (_, i) => {
      const t = (i * Math.PI) / 48;
      return [
        center.lng + (Math.cos(t) * degrees) / Math.cos((center.lat * Math.PI) / 180),
        center.lat + Math.sin(t) * degrees,
      ];
    });
    data('picker-area', { type: 'LineString', coordinates });
  }
  function destroy() {
    pickingMaps.delete(map);
    for (const layer of hiddenBuildings) {
      if (map.getLayer(layer.id))
        map.setLayoutProperty(layer.id, 'visibility', layer.layout?.visibility ?? 'visible');
    }
    for (const id of layers.reverse()) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of sources) if (map.getSource(id)) map.removeSource(id);
  }
  function clear() {
    showFloor();
    selectedShape = undefined;
    selectedCadastre = undefined;
    outline();
    data('picker-area', empty);
    data('picker-focus', empty);
  }
  pickingMaps.add(map);
  return {
    get selectedShape() {
      return selectedShape;
    },
    get selectedCadastre() {
      return selectedCadastre;
    },
    district,
    openBuilding,
    highlightCandidates,
    setCadastre,
    showFloor,
    clear,
    hit,
    outline,
    select,
    area,
    destroy,
  };
}
