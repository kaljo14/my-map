import { distance, footprint, type Location } from './buildingPicker';

export interface Side {
  direction: string;
  line: GeoJSON.LineString;
  point: Location;
  metres: number;
}
export interface MappedUnit {
  label: string;
  address: string;
  level?: string;
  location: Location;
  shape?: GeoJSON.Polygon;
}
export interface Property {
  address: string;
  nearbyAddress?: string;
  incomplete?: boolean;
  name?: string;
  use?: string;
  levels?: string;
  flats?: string;
  osmId?: number;
  units: MappedUnit[];
}
type Tags = Record<string, string>;
interface Element {
  type: 'node' | 'way';
  id: number;
  tags?: Tags;
  lat?: number;
  lon?: number;
  geometry?: { lat: number; lon: number }[];
}

// Project to metres near the click. Ring winding determines which normal points outside.
export function nearestSide(polygon: GeoJSON.Polygon, at: Location): Side | undefined {
  const ring = polygon.coordinates[0]!;
  const scale = Math.cos((at.lat * Math.PI) / 180);
  let winding = 0;
  let best: Side | undefined;
  let angle = 0;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1]!,
      b = ring[i]!;
    const x = (a[0]! - at.lng) * scale,
      y = a[1]! - at.lat;
    const dx = (b[0]! - a[0]!) * scale,
      dy = b[1]! - a[1]!;
    winding += x * dy - y * dx;
    const square = dx * dx + dy * dy;
    if (!square) continue;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / square));
    const point = { lng: a[0]! + (t * dx) / scale, lat: a[1]! + t * dy };
    const metres = distance(at, point);
    if (!best || metres < best.metres) {
      angle = Math.atan2(dy, -dx);
      best = { direction: '', line: { type: 'LineString', coordinates: [a, b] }, point, metres };
    }
  }
  if (best)
    best.direction = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'][
      (Math.round((angle * 4) / Math.PI) + (winding < 0 ? 4 : 0) + 8) % 8
    ]!;
  return best;
}

function address(tags: Tags) {
  const street = tags['addr:street'] || tags['addr:place'];
  const number = tags['addr:housenumber'] || tags['addr:blocknumber'];
  return [street, number && (street ? number : '№ ' + number)].filter(Boolean).join(' ');
}
function shape(row: Element): GeoJSON.Polygon | undefined {
  const path = row.geometry;
  if (!path || path.length < 4 || !path.every((p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)))
    return;
  if (path[0]!.lat !== path[path.length - 1]!.lat || path[0]!.lon !== path[path.length - 1]!.lon) return;
  return { type: 'Polygon', coordinates: [path.map((p) => [p.lon, p.lat])] };
}
export function readProperty(elements: Element[], polygon: GeoJSON.Polygon, pin: Location): Property {
  const building = elements.find((row) => {
    if (!row.tags?.building || row.tags.building === 'no') return false;
    const g = shape(row);
    return g && footprint(g, pin);
  });
  const tags = building?.tags ?? {};
  const result: Property = {
    address: address(tags),
    name: tags.name,
    use: tags.building === 'yes' ? undefined : tags.building,
    levels: tags['building:levels'],
    flats: tags['building:flats'],
    osmId: building?.id,
    units: [],
  };
  const addresses = new Set<string>();
  const full = building && shape(building);
  for (const row of elements) {
    const t = row.tags;
    if (!t || row === building) continue;
    const g = shape(row);
    let point: Location;
    if (row.type === 'node' && row.lat != null && row.lon != null) point = { lat: row.lat, lng: row.lon };
    else if (g) {
      const vertices = g.coordinates[0]!.slice(0, -1);
      if (!vertices.every(([lng, lat]) => footprint(polygon, { lat: lat!, lng: lng! }))) continue;
      point = vertices.reduce(
        (p, v) => ({ lng: p.lng + v[0]! / vertices.length, lat: p.lat + v[1]! / vertices.length }),
        { lat: 0, lng: 0 },
      );
    } else continue;
    const entrance = t.entrance && t.entrance !== 'no';
    const onWall = entrance && (nearestSide(polygon, point)?.metres ?? Infinity) < 1;
    if (!footprint(polygon, point) && !onWall) continue;
    if (
      full &&
      !footprint(full, point) &&
      !(entrance && (nearestSide(full, point)?.metres ?? Infinity) < 0.2)
    )
      continue;
    const addr = address(t);
    if (addr) addresses.add(addr);
    const unit = t['addr:unit'] || t['addr:door'] || (t.room === 'apartment' && t.ref);
    const label = [
      entrance && ('Entrance ' + (t['addr:entrance'] || t.ref || t.name || '')).trim(),
      unit && 'Unit ' + unit,
      t['addr:flats'] && 'Flats ' + t['addr:flats'],
      t.shop && (t.name || 'Shop'),
    ]
      .filter(Boolean)
      .join(' · ');
    if (label)
      result.units.push({
        label,
        address: addr,
        level: t.level || t['addr:floor'],
        location: point,
        shape: g,
      });
  }
  if (!result.address && addresses.size === 1) result.address = [...addresses][0]!;
  result.units.sort((a, b) => a.label.localeCompare(b.label, 'bg', { numeric: true }));
  return result;
}

export async function lookupProperty(
  polygon: GeoJSON.Polygon,
  pin: Location,
  signal: AbortSignal,
): Promise<Property> {
  const ring = polygon.coordinates[0]!;
  const xs = ring.map((p) => p[0]!),
    ys = ring.map((p) => p[1]!);
  const box = [
    Math.max(pin.lat - 0.002, Math.min(...ys) - 0.00005),
    Math.max(pin.lng - 0.003, Math.min(...xs) - 0.00008),
    Math.min(pin.lat + 0.002, Math.max(...ys) + 0.00005),
    Math.min(pin.lng + 0.003, Math.max(...xs) + 0.00008),
  ]
    .map((x) => x.toFixed(7))
    .join(',');
  const q =
    '[out:json][timeout:8];(way[building](' +
    box +
    ');nw[~"^(entrance|addr:unit|addr:door|addr:flats|addr:housenumber|shop|indoor)$"~"."](' +
    box +
    '););out geom 400;';
  const result = readProperty([], polygon, pin);
  let available = false;
  await Promise.allSettled([
    (async () => {
      const res = await fetch(
        'https://overpass-api.de/api/interpreter?' + new URLSearchParams({ data: q }),
        { signal },
      );
      if (!res.ok) throw Error();
      const raw = await res.json();
      if (!Array.isArray(raw.elements) || raw.remark) throw Error();
      Object.assign(result, readProperty(raw.elements, polygon, pin));
      available = true;
    })(),
    (async () => {
      const res = await fetch(
        'https://photon.komoot.io/reverse?' +
          new URLSearchParams({ lat: pin.lat.toFixed(6), lon: pin.lng.toFixed(6), limit: '1' }),
        { signal },
      );
      if (!res.ok) throw Error();
      const first = (await res.json()).features?.[0];
      if (!first) return;
      const [lng, lat] = first.geometry.coordinates;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || distance(pin, { lng, lat }) > 80) return;
      const p = first.properties;
      result.nearbyAddress = [p.street, p.housenumber, p.city].filter(Boolean).join(' ');
    })(),
  ]);
  result.incomplete = !available;
  if (!available && !result.nearbyAddress) throw Error('OSM lookup unavailable');
  return result;
}

// A 2D click cannot disambiguate stacked units on separate floors.
export function unitAt(units: MappedUnit[], point: Location) {
  const matches = units.filter((u) =>
    u.shape ? footprint(u.shape, point) : distance(u.location, point) < 2,
  );
  return matches.length === 1 ? units.indexOf(matches[0]!) : -1;
}
