import polylabel from 'polylabel'
import type { Vertex } from '@/api/districts'

export function fitCount(rings: Vertex[][], count: number) {
  const pole = polylabel(rings, 0.75)
  // Fit the entire text rectangle (including its halo) in the inscribed circle.
  const aspect = String(count).length * 0.64
  const size = Math.min(48, Math.floor((2 * pole.distance - 4) / Math.hypot(aspect, 1.15)))
  if (size < 9) return
  return { x: pole[0], y: pole[1], size, radius: pole.distance, count }
}
