export interface Unit {
  id: string;
  kind: 'apartment' | 'retail';
  entrance?: string;
  floor?: string;
  number?: string;
  area?: number;
}
export interface Building {
  building_id: string;
  source?: 'AGCC' | 'API';
  floors?: number;
  objectCount?: number;
  footprintArea?: number;
  address?: string;
  units?: Unit[];
}
export type Collection = GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, Building>;

export type Box = [number, number, number, number];
type Source = NonNullable<Building['source']>;
type RecordFields = Record<string, unknown>;
export const emptyBuildings = (): Collection => ({ type: 'FeatureCollection', features: [] });

function numberValue(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function building(fields: RecordFields, source: Source): Building | undefined {
  const p: RecordFields = {};
  for (const [key, value] of Object.entries(fields)) p[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = value;
  // INSPIRE local identifiers can have a namespace prefix. An ArcGIS
  // feature/object ID is never a substitute for a four-part cadastral ID.
  const identifiers = [
    p.localid,
    p.inspireidlocalid,
    p.identifier,
    p.upi,
    p.cadastralid,
    ...Object.values(p),
  ];
  for (const raw of identifiers) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim().match(/(?:^|[^0-9.]|[A-Za-z]\.)(([0-9]{1,5})\.\d+\.\d+\.\d+)$/)?.[1];
    if (id)
      return {
        building_id: id,
        source,
        floors: numberValue(p.numberoffloorsaboveground ?? p.nmbfloors ?? p.floors),
        objectCount: numberValue(p.nmbobjects ?? p.numberofbuildingunits),
        footprintArea: numberValue(p.cadarea),
      };
  }
}

function validRing(ring: GeoJSON.Position[]) {
  return (
    Array.isArray(ring) &&
    ring.length >= 4 &&
    ring.every(
      (xy) =>
        Array.isArray(xy) &&
        Number.isFinite(xy[0]) &&
        Number.isFinite(xy[1]) &&
        xy[0]! >= 22 &&
        xy[0]! <= 29 &&
        xy[1]! >= 41 &&
        xy[1]! <= 45,
    )
  );
}

export function parseFeatures(raw: any, source: Source): Collection {
  if (raw?.type !== 'FeatureCollection' || !Array.isArray(raw.features))
    throw Error('Invalid cadastral response');
  const result = emptyBuildings();
  for (const row of raw.features) {
    const g = row?.geometry;
    const polygons =
      g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    if (
      !Array.isArray(polygons) ||
      !polygons.length ||
      !polygons.every(
        (poly: GeoJSON.Position[][]) => Array.isArray(poly) && poly.length && poly.every(validRing),
      )
    )
      continue;
    const properties = building(row.properties ?? {}, source);
    if (properties) result.features.push({ type: 'Feature', geometry: g, properties });
  }
  if (raw.features.length && !result.features.length) throw Error('No usable cadastral IDs or footprints');
  return result;
}

export function mergeBuildings(local: Collection, live: Collection) {
  const records = new Map(local.features.map((f) => [f.properties.building_id, f]));
  for (const f of live.features) {
    const key = f.properties.building_id;
    const saved = records.get(key);
    records.set(key, saved ? { ...f, properties: { ...saved.properties, ...f.properties } } : f);
  }
  return { type: 'FeatureCollection' as const, features: [...records.values()] };
}

export async function fetchBuildings(box: Box, signal: AbortSignal, request = fetch) {
  const [west, south, east, north] = box;
  if (east < 22 || west > 29 || north < 41 || south > 45) return emptyBuildings();
  if (!(east > west && north > south && east - west < 0.08 && north - south < 0.06)) throw Error('Zoom in');
  let empty = false;
  for (const source of ['AGCC', 'API'] as const) {
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    signal.throwIfAborted();
    signal.addEventListener('abort', abort);
    const timer = setTimeout(abort, 8000);
    try {
      const query = new URLSearchParams({
        f: 'geojson',
        where: '1=1',
        geometry: box.map((x) => x.toFixed(7)).join(','),
        geometryType: 'esriGeometryEnvelope',
        inSR: '4326',
        outSR: '4326',
        spatialRel: 'esriSpatialRelIntersects',
        returnGeometry: 'true',
        outFields: source === 'AGCC' ? '*' : 'upi,nmbfloors,nmbobjects,CadArea',
      });
      const url = '/cadastre-live/' + source.toLowerCase() + '?' + query;
      const response = await request(url, {
        signal: timeout.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) continue;
      const body = await response.json();
      const data = parseFeatures(body, source);
      if (!data.features.length) {
        empty = true;
        continue;
      }
      const partial = Boolean(
        body.exceededTransferLimit ||
          body.properties?.exceededTransferLimit ||
          body.features.length >= 1000,
      );
      return { ...data, partial };
    } catch {
      signal.throwIfAborted();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
  if (empty) return emptyBuildings();
  throw Error('Cadastre unavailable');
}
