import type { Location } from '@/composables/buildingPicker'

export type Exit = Location & { id: number; name: string; en: string; ref: string }
export type Graph = { nodes: Uint32Array; offsets: Uint32Array; edges: Uint32Array }
export type Vertex = Location & { crossing: boolean; steps: boolean; barrier: boolean; street: boolean }
export type Route = {
  path: Vertex[]
  length: number
  fromGap: number
  toGap: number
  direct: number
  start: Location
  end: Location
}
export type Gap = 'bounds' | 'far' | 'snap' | 'disconnected' | 'same'
export const routeUrl = '/intelligence/field-routes.bin'
export const exitsUrl = '/intelligence/field-exits.json'
const MASK = 0x0fffffff
const X = 81900,
  Y = 111200
const dx = (a: Location, b: Location) => (a.lng - b.lng) * X
const dy = (a: Location, b: Location) => (a.lat - b.lat) * Y
export const metres = (a: Location, b: Location) => Math.hypot(dx(a, b), dy(a, b))

let graph: Promise<Graph> | undefined
let exits: Promise<Exit[]> | undefined

export function loadExits() {
  return (exits ??= fetch(exitsUrl, { signal: AbortSignal.timeout(10000) })
    .then(async (response) => {
      if (!response.ok) throw Error('Missing exit snapshot')
      const data: Exit[] = await response.json()
      if (
        !Array.isArray(data) ||
        data.length !== 283 ||
        data.some(
          (e) =>
            !Number.isSafeInteger(e.id) ||
            !Number.isFinite(e.lat) ||
            !Number.isFinite(e.lng) ||
            typeof e.name !== 'string' ||
            typeof e.en !== 'string' ||
            typeof e.ref !== 'string',
        )
      )
        throw Error('Invalid exit snapshot')
      return data
    })
    .catch((error) => {
      exits = undefined
      throw error
    }))
}

export function decodeGraph(data: ArrayBuffer): Graph {
  const values = new Uint32Array(data)
  const n = values[1]!
  if (values[0] !== 0x3152464c || !n || 2 * n + 3 > values.length) throw Error('Invalid graph')
  const nodes = values.subarray(2, 2 + n),
    offsets = values.subarray(2 + n, 3 + n * 2),
    edges = values.subarray(3 + n * 2)
  if (
    offsets[0] !== 0 ||
    offsets[n] !== edges.length ||
    offsets.some((v, i) => i > 0 && v < offsets[i - 1]!) ||
    edges.some((e) => (e & MASK) >= n)
  )
    throw Error('Invalid links')
  return { nodes, offsets, edges }
}

export function loadGraph() {
  return (graph ??= fetch(routeUrl, { signal: AbortSignal.timeout(30000) })
    .then(async (r) => {
      if (!r.ok || !r.body) throw Error('Missing network')
      return decodeGraph(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
    })
    .catch((error) => {
      graph = undefined
      throw error
    }))
}

function point(n: number): Location {
  return { lng: 23 + (n & 0xffff) / 100000, lat: 42.5 + (n >>> 16) / 100000 }
}
function snap(g: Graph, p: Location) {
  let index = -1,
    gap = 35
  const x = (p.lng - 23) * 100000,
    y = (p.lat - 42.5) * 100000
  for (let i = 0; i < g.nodes.length; i++) {
    const n = g.nodes[i]!
    const a = (((n & 0xffff) - x) * X) / 100000
    if (Math.abs(a) > gap) continue
    const b = (((n >>> 16) - y) * Y) / 100000
    if (Math.abs(b) > gap) continue
    const d = Math.hypot(a, b)
    if (d <= gap) {
      index = i
      gap = d
    }
  }
  return { index, gap }
}

type Entry = { id: number; distance: number; priority: number }
function push(heap: Entry[], value: Entry) {
  let i = heap.length
  while (i > 0) {
    const j = (i - 1) >> 1
    if (heap[j]!.priority <= value.priority) break
    heap[i] = heap[j]!
    i = j
  }
  heap[i] = value
}
function pop(heap: Entry[]) {
  const best = heap[0]!
  const last = heap.pop()!
  if (heap.length) {
    let i = 0
    while (2 * i + 1 < heap.length) {
      let j = 2 * i + 1
      if (j + 1 < heap.length && heap[j + 1]!.priority < heap[j]!.priority) j++
      if (heap[j]!.priority >= last.priority) break
      heap[i] = heap[j]!
      i = j
    }
    heap[i] = last
  }
  return best
}

// A* over public OSM way nodes, with a Euclidean lower bound. Endpoint
// gaps remain separate and never count as a mapped or walkable link.
export function previewRoute(g: Graph, start: Location, end: Location): Gap | Route {
  const direct = metres(start, end)
  if ([start, end].some((p) => !(p.lng >= 23.129 && p.lng <= 23.525 && p.lat >= 42.557 && p.lat <= 42.825)))
    return 'bounds'
  if (direct > 2000) return 'far'
  const a = snap(g, start),
    b = snap(g, end)
  if (a.index < 0 || b.index < 0) return 'snap'
  if (a.index === b.index) return 'same'
  const target = point(g.nodes[b.index]!)
  const best = new Map<number, { distance: number; parent: number; flags: number }>()
  best.set(a.index, { distance: 0, parent: -1, flags: 0 })
  const heap = [{ id: a.index, priority: 0, distance: 0 }]
  while (heap.length) {
    const { id, distance } = pop(heap)
    if (distance !== best.get(id)!.distance) continue
    if (id === b.index) {
      const path: Vertex[] = []
      let current = id
      while (current !== -1) {
        const { parent, flags } = best.get(current)!
        path.push({
          ...point(g.nodes[current]!),
          crossing: !!(flags & 0x10000000),
          steps: !!(flags & 0x20000000),
          street: !!(flags & 0x40000000),
          barrier: !!(flags & 0x80000000),
        })
        current = parent
      }
      return { path: path.reverse(), length: distance, fromGap: a.gap, toGap: b.gap, start, end, direct }
    }
    const p = point(g.nodes[id]!)
    for (let i = g.offsets[id]!; i < g.offsets[id + 1]!; i++) {
      const flags = g.edges[i]!
      const to = flags & MASK
      const q = point(g.nodes[to]!)
      const d = distance + metres(p, q)
      if (d > 3000 || d >= (best.get(to)?.distance ?? Infinity)) continue
      best.set(to, { distance: d, parent: id, flags })
      push(heap, { id: to, distance: d, priority: d + metres(q, target) })
    }
  }
  return 'disconnected'
}

// Project each business to its nearest segment. Distance along the preview
// gives the order to inspect. Side of street and actual access are unknown.
export function alongRoute<T extends Location>(path: Location[], places: T[], buffer = 20) {
  if (path.length < 2) return []
  const west = Math.min(...path.map((p) => p.lng)) - buffer / X
  const east = Math.max(...path.map((p) => p.lng)) + buffer / X
  const south = Math.min(...path.map((p) => p.lat)) - buffer / Y
  const north = Math.max(...path.map((p) => p.lat)) + buffer / Y
  const hits: { place: T; offset: number; along: number }[] = []
  for (const place of places) {
    if (place.lng < west || place.lng > east || place.lat < south || place.lat > north) continue
    let along = 0,
      best = Infinity,
      length = 0
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1]!,
        q = path[i]!
      const x = dx(q, p),
        y = dy(q, p),
        sx = dx(place, p),
        sy = dy(place, p)
      const len = Math.hypot(x, y)
      if (!len) continue
      const f = Math.max(0, Math.min(1, (sx * x + sy * y) / (len * len)))
      const d = Math.hypot(sx - f * x, sy - f * y)
      if (d < best) {
        best = d
        along = length + f * len
      }
      length += len
    }
    if (best <= buffer) hits.push({ place, along, offset: best })
  }
  return hits.sort((a, b) => a.along - b.along)
}

export function diagram(route: Route) {
  const all = [route.start, ...route.path, route.end]
  const x = all.map((p) => dx(p, route.start)),
    y = all.map((p) => -dy(p, route.start))
  const left = Math.min(...x),
    right = Math.max(...x),
    top = Math.min(...y),
    bottom = Math.max(...y)
  const scale = Math.min(270 / Math.max(1, right - left), 116 / Math.max(1, bottom - top))
  const at = (p: Location) => ({
    x: 160 + scale * (dx(p, route.start) - (left + right) / 2),
    y: 80 + scale * (-dy(p, route.start) - (top + bottom) / 2),
  })
  const poly = (ps: Location[]) => ps.map((p) => at(p).x.toFixed(1) + ',' + at(p).y.toFixed(1)).join(' ')
  return {
    path: poly(route.path),
    start: at(route.start),
    end: at(route.end),
    before: poly([route.start, route.path[0]!]),
    after: poly([route.path.at(-1)!, route.end]),
    crossings: route.path.filter((p) => p.crossing).map(at),
    at,
  }
}
