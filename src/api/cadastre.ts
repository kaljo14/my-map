import httpClient from './httpClient'

export type CadastralBuildingKey = { building_id: string; version: string }

type BuildingGeometry = GeoJSON.Polygon | GeoJSON.MultiPolygon

export type CadastralFootprints = GeoJSON.FeatureCollection<BuildingGeometry, CadastralBuildingKey> & {
  partial: boolean
}

export type CadastralUnit = {
  id: string
  kind: 'apartment' | 'retail' | 'other'
  purpose?: string
  address?: string
  shapes?: { floor?: string; geometry: BuildingGeometry }[]
  entrance?: string
  floor?: string
  number?: string
  area?: number
}

export type CadastralBuilding = CadastralBuildingKey & {
  address?: string
  geometry: BuildingGeometry
  floors?: number
  footprint_area?: number
  purpose?: string
  source: string
  effective_date: string
  units: CadastralUnit[]
}

const endpoint = '/api/cadastre/buildings'

export async function getCadastreFootprints(
  bounds: number[],
  signal: AbortSignal,
): Promise<CadastralFootprints> {
  const query = new URLSearchParams({
    bbox: bounds.map((n) => n.toFixed(7)).join(','),
  })
  const response = await httpClient.get(`${endpoint}?${query}`, signal)
  if (!response.ok) throw new Error('Cadastre footprints unavailable')
  return response.json()
}

export async function getCadastralBuilding(
  key: CadastralBuildingKey,
  signal: AbortSignal,
): Promise<CadastralBuilding> {
  const query = new URLSearchParams({ version: key.version })
  const response = await httpClient.get(`${endpoint}/${encodeURIComponent(key.building_id)}?${query}`, signal)
  if (!response.ok) throw new Error('Cadastral building unavailable')
  return response.json()
}

export type PropertyHit = {
  building_id: string
  unit_id?: string
  address?: string
  lat: number
  lng: number
}

export async function searchCadastre(
  version: string,
  q: string,
  signal: AbortSignal,
): Promise<PropertyHit[]> {
  const params = new URLSearchParams({ version, q })
  const response = await httpClient.get('/api/cadastre/search?' + params, signal)
  if (!response.ok) throw new Error('Search unavailable')
  return response.json()
}

export type RentalArea = GeoJSON.FeatureCollection<BuildingGeometry, { label: string; exact: boolean }>
export async function getRentalArea(source: string, id: number, signal: AbortSignal): Promise<RentalArea> {
  const params = new URLSearchParams({ source, offer_id: String(id) })
  const response = await httpClient.get('/api/cadastre/rental-area?' + params, signal)
  if (!response.ok) throw new Error('Area unavailable')
  return response.json()
}
