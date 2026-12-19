import type {
  ExpressionSpecification,
  Map as MapLibreMap,
  SymbolLayerSpecification,
} from 'maplibre-gl'

export interface Badge {
  path: string
  color: string
}

export type Badges = Record<string, Badge>

// Draw each design once per style. MapLibre shares the image across all matching features.
export function badgeLayout(
  map: MapLibreMap,
  prefix: string,
  badges: Badges,
  key: ExpressionSpecification,
): SymbolLayerSpecification['layout'] {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 72
  const ctx = canvas.getContext('2d')!
  ctx.scale(3, 3)
  for (const [name, { path, color }] of Object.entries(badges)) {
    const id = prefix + name
    if (map.hasImage(id)) continue
    ctx.clearRect(0, 0, 24, 24)
    ctx.beginPath()
    ctx.roundRect(1, 1, 22, 22, 6)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.save()
    ctx.translate(4, 4)
    ctx.scale(2 / 3, 2 / 3)
    ctx.fillStyle = '#fff'
    ctx.fill(new Path2D(path))
    ctx.restore()
    map.addImage(id, ctx.getImageData(0, 0, 72, 72), { pixelRatio: 3 })
  }

  return {
    visibility: 'none',
    'icon-image': ['concat', prefix, key],
    'icon-size': [
      'interpolate',
      ['linear'],
      ['zoom'],
      10,
      0.6,
      14,
      0.78,
      17,
      1,
      19,
      1.2,
    ],
    'icon-padding': 0,
    'icon-allow-overlap': false,
  }
}

export function badgeKey(
  field: string,
  badges: Badges,
  fallback: string | ExpressionSpecification = 'other',
): ExpressionSpecification {
  return [
    'match',
    ['get', field],
    Object.keys(badges),
    ['get', field],
    fallback,
  ]
}
