import { corners, mesh } from './gridMesh'
import { isAccess, landClasses, say, type GridKey } from './intelligence'
import type { Language } from '@/language'

const [west, north] = corners[0]! as [number, number]
const [east, south] = corners[1]! as [number, number]
export const gridBounds: [number, number, number, number] = [
  west,
  south,
  east,
  north,
]
const mercator = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180))
const top = mercator(north),
  extent = top - mercator(south)
const width = 520,
  height = 510
// Interpolate the inverse projection on a 16 x 16 mesh in Web Mercator.
// Build the heatmap and pick cells with the same transform. Four corners alone
// would distort the 100 m cells as the EPSG:3035 grid rotates across Sofia.
function index(u: number, v: number) {
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return -1
  const x = u * 16,
    y = v * 16,
    i = Math.floor(x),
    j = Math.floor(y),
    p = j * 17 + i
  const a = mesh[p]!,
    b = mesh[p + 1]!,
    c = mesh[p + 17]!,
    d = mesh[p + 18]!
  const dx = x - i,
    dy = y - j
  const nw = (1 - dx) * (1 - dy),
    ne = dx * (1 - dy),
    sw = (1 - dx) * dy,
    se = dx * dy
  const col = Math.floor(a[0]! * nw + b[0]! * ne + c[0]! * sw + d[0]! * se)
  const row = Math.floor(a[1]! * nw + b[1]! * ne + c[1]! * sw + d[1]! * se)
  return col < 0 || row < 0 || row >= height || col >= width
    ? -1
    : row * width + col
}
export const cellIndex = (lng: number, lat: number) =>
  index((lng - west) / (east - west), (top - mercator(lat)) / extent)
const bands = (key: GridKey) => (isAccess(key) || key === 'SurfaceHeat' ? 2 : 1)
export function readGrid(key: GridKey, buffer: ArrayBuffer) {
  if (buffer.byteLength !== width * height * bands(key) * 2)
    throw Error('Incomplete grid')
  const view = new DataView(buffer)
  const grid = new Uint16Array(buffer.byteLength / 2)
  for (let i = 0; i < grid.length; i++) grid[i] = view.getUint16(i * 2, true)
  return grid
}
export function sample(
  grid: Uint16Array,
  key: GridKey,
  idx: number,
  average = false,
) {
  if (idx < 0 || idx >= width * height) return null
  const v = grid[idx * bands(key) + (isAccess(key) && average ? 1 : 0)]
  if (v === undefined || v === 65535) return null
  return key === 'SurfaceHeat' ? (v - 1000) / 10 : v
}
const accessColors = ['#086956', '#55b699', '#f2d472', '#ec8839', '#b63637']
const palette: Record<GridKey, { colors: string[]; cuts: number[] }> = {
  Residents100m: {
    colors: ['#e2eff5', '#acd7df', '#4aabca', '#2c68aa', '#552585'],
    cuts: [1, 10, 40, 100, 150],
  },
  PrimarySchools: { colors: accessColors, cuts: [0, 300, 600, 1000, 2000] },
  HealthAccess: { colors: accessColors, cuts: [0, 180, 300, 600, 900] },
  EVAccess: { colors: accessColors, cuts: [0, 400, 800, 1500, 3000] },
  TreeCover: {
    colors: ['#e7ded0', '#c3d788', '#81bc65', '#368c61', '#064d44'],
    cuts: [0, 10, 25, 50, 75],
  },
  SurfaceHeat: {
    colors: [
      '#2759a7',
      '#579bc6',
      '#a2d8e6',
      '#eae5da',
      '#ffd074',
      '#ef783d',
      '#ae2943',
    ],
    cuts: [-Infinity, -6, -3, -1, 1, 3, 6],
  },
  LandUse: {
    colors: [
      '#bd8092',
      '#7b61ac',
      '#525e6f',
      '#70b34b',
      '#13775a',
      '#dfb759',
      '#358dce',
      '#b6aaa0',
    ],
    cuts: [1, 2, 3, 4, 5, 6, 7, 8],
  },
}
export function displayValue(
  key: GridKey,
  v: number,
  lang: Language,
  legend = false,
) {
  const bg = lang === 'bg'
  if (key === 'LandUse') return say(landClasses[v - 1]!, lang)
  if (key === 'HealthAccess')
    return (legend ? v / 60 : Math.round(v / 6) / 10) + (bg ? ' мин' : ' min')
  if (key === 'TreeCover') return v + '%'
  if (key === 'SurfaceHeat')
    return (
      (v === -Infinity ? '< −6' : (v > 0 ? '+' : '') + v) +
      (legend ? '' : ' °C')
    )
  if (key === 'Residents100m')
    return String(v) + (legend ? '' : bg ? ' жители' : ' residents')
  return v + (bg ? ' м' : ' m')
}
export const gridLegend = (key: GridKey, lang: Language) =>
  palette[key].cuts.map((v, i) => ({
    color: palette[key].colors[i]!,
    label: displayValue(key, v, lang, true),
  }))
// Paint only visible XYZ tiles. Pixel centres use the same inverse projection
// as map clicks. A single stretched preview image loses street-level detail.
export const tileSize = 256
export function raster(grid: Uint16Array, key: GridKey, average: boolean) {
  const { colors, cuts } = palette[key]
  const rgba = colors.map((c) => [
    parseInt(c.slice(1, 3), 16),
    parseInt(c.slice(3, 5), 16),
    parseInt(c.slice(5, 7), 16),
  ])
  const cells = new Int8Array(width * height).fill(-1)
  for (let i = 0; i < cells.length; i++) {
    const v = sample(grid, key, i, average)
    if (v == null) continue
    for (let j = cuts.length - 1; j >= 0; j--)
      if (v >= cuts[j]!) {
        cells[i] = j
        break
      }
  }
  return (z: number, x: number, y: number) => {
    const pixels = new Uint8ClampedArray(tileSize * tileSize * 4)
    const scale = 1 / (tileSize * 2 ** z)
    const du = (360 * scale) / (east - west),
      dv = (2 * Math.PI * scale) / extent
    const u0 = du * (x * tileSize + 0.5) - (180 + west) / (east - west)
    const v0 = dv * (y * tileSize + 0.5) + (top - Math.PI) / extent
    for (let row = 0; row < tileSize; row++) {
      const v = v0 + dv * row
      for (let col = 0; col < tileSize; col++) {
        const cell = index(u0 + du * col, v)
        if (cell < 0) continue
        const color = rgba[cells[cell]!]
        if (!color) continue
        const p = (row * tileSize + col) * 4
        pixels[p] = color[0]!
        pixels[p + 1] = color[1]!
        pixels[p + 2] = color[2]!
        pixels[p + 3] = 255
      }
    }
    return pixels
  }
}
