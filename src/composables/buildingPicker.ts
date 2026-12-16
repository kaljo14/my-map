import type { Map as LibreMap, GeoJSONSource, Point } from 'maplibre-gl';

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
    if (
      rings[0] &&
      contains(rings[0], location) &&
      !rings.slice(1).some((ring) => contains(ring, location))
    )
      return { type: 'Polygon', coordinates: rings };
  }
}
type Hit = { geometry: GeoJSON.Polygon };

const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
export const minimumZoom = 16;

const pickingMaps = new WeakSet<LibreMap>();
export function pickingBuilding(map: LibreMap) {
  return pickingMaps.has(map);
}

export function createPicker(map: LibreMap) {
  const layers: string[] = [];
  const sources: string[] = [];
  const style = map.getStyle();
  const base = style.layers.find((l) => 'source-layer' in l && l['source-layer'] === 'building');
  const vector =
    base && 'source' in base ? style.sources[base.source] : style.sources['basemap-openmaptiles'];

  // Keep the picker overlay independent of light/dark style replacement.
  const accent =
    typeof document === 'undefined'
      ? '#d97757'
      : getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim() || '#d97757';
  if (vector?.type === 'vector') {
    map.addSource('picker-osm', vector);
    sources.push('picker-osm');
    map.addLayer({
      id: 'picker-osm',
      source: 'picker-osm',
      'source-layer': 'building',
      type: 'fill',
      minzoom: minimumZoom,
      paint: { 'fill-color': '#8a7e72', 'fill-opacity': 0.16, 'fill-outline-color': '#8a7e72' },
    });
    layers.push('picker-osm');
  }
  for (const id of ['picker-focus', 'picker-hover', 'picker-area', 'picker-unit']) {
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

  map.addLayer({
    id: 'picker-unit-shape',
    source: 'picker-unit',
    type: 'fill',
    filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'fill-color': accent, 'fill-opacity': 0.82, 'fill-outline-color': '#fff3de' },
  });
  for (const [suffix, color, width] of [
    ['halo', '#fff3de', 9],
    ['edge', '#c86843', 5],
  ] as const) {
    map.addLayer({
      id: 'picker-unit-' + suffix,
      source: 'picker-unit',
      type: 'line',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': color, 'line-width': width },
    });
  }
  map.addLayer({
    id: 'picker-unit-pin',
    source: 'picker-unit',
    type: 'circle',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-color': '#fff3de',
      'circle-stroke-color': '#c86843',
      'circle-stroke-width': 3,
      'circle-radius': 6,
    },
  });
  layers.push('picker-unit-shape', 'picker-unit-halo', 'picker-unit-edge', 'picker-unit-pin');

  let selectedShape: GeoJSON.Polygon | undefined;
  function showUnit(point?: Location, detail?: GeoJSON.Polygon | GeoJSON.LineString) {
    const features: GeoJSON.Feature[] = [];
    if (detail) features.push({ type: 'Feature', properties: {}, geometry: detail });
    if (point)
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [point.lng, point.lat] },
      });
    data('picker-unit', { type: 'FeatureCollection', features });
    map.setLayoutProperty('picker-dot', 'visibility', point ? 'none' : 'visible');
  }

  function hit(point: Point, location?: Location): Hit | undefined {
    if (map.getZoom() < minimumZoom || !map.getLayer('picker-osm')) return;
    const at = location ?? map.unproject(point);
    for (const feature of map.queryRenderedFeatures(point, { layers: ['picker-osm'] })) {
      const geometry = footprint(feature.geometry, at);
      if (geometry) return { geometry };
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
    const feature = hit(point, location);
    selectedShape = feature?.geometry;
    showUnit();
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
    for (const id of layers.reverse()) if (map.getLayer(id)) map.removeLayer(id);
    for (const id of sources) if (map.getSource(id)) map.removeSource(id);
  }
  function clear() {
    selectedShape = undefined;
    showUnit();
    outline();
    data('picker-area', empty);
    data('picker-focus', empty);
  }
  pickingMaps.add(map);
  return {
    get selectedShape() {
      return selectedShape;
    },
    showUnit,
    clear,
    hit,
    outline,
    select,
    area,
    destroy,
    hasBase: vector?.type === 'vector',
  };
}
