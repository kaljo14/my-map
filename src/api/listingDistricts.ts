import { reviewedOutlines } from './areaGroups'
import { districtKey, type Vertex } from './districts'
import areas from './pinAreas.json' with { type: 'json' }

// The exported outlines are buffered. Only use them to frame the camera.
// Clicks and highlights always use the original SofiaPlan tile labels.
const shapes = areas as [string, Vertex[][]][]
export const boundaryNames = shapes.map(([label]) => label)
const groups = reviewedOutlines(boundaryNames)
const outlines = shapes.map(([label, rings]) => ({ label, id: districtKey(label), points: rings[0]! }))

export function districtBounds(name: string): [Vertex, Vertex] | undefined {
  const id = districtKey(name)
  const labels = groups.get(id)
  const matches = outlines.filter(shape => labels ? labels.includes(shape.label) : shape.id === id)
  if (matches.length !== (labels?.length ?? 1)) return
  const points = matches.flatMap(shape => shape.points)
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
}

// Preserve the exact API value for filtering. A shared spelling must not
// silently select one of several different inventory groups.
export function listingDistricts(names: string[], selected = '') {
  const lookup = new Map<string, string>()
  for (const name of new Set(names)) {
    const id = districtKey(name)
    if (id) lookup.set(id, lookup.has(id) ? '' : name)
  }
  const result = new Map<string, string>()
  for (const { label, id } of outlines) {
    const name = lookup.get(id)
    if (name && !groups.has(id)) result.set(label, name)
  }
  for (const [id, labels] of groups) {
    const name = lookup.get(id)
    if (!name) continue
    for (const label of labels) {
      if (name === selected || !result.has(label)) result.set(label, name)
    }
  }
  return result
}
