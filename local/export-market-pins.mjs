// Generate the Go server's exact copy of the active pin check, with no
// listing data. Source polygons from SofiaPlan dataset 297 are buffered
// and simplified by local/export_pin_areas.py. Run from the frontend root.
import { register } from 'node:module'

register('../tests/source-loader.mjs', import.meta.url)
const { portalPinRules } = await import('../src/api/portalPins.ts')
const { commercialLabels } = await import('../src/api/commercialLabels.ts')
const { rings, ...rules } = portalPinRules()
const metadata = {
  source: 'Софияплан · 297 · https://sofiaplan.bg/api/ · 1000 m buffer, 12 m simplification',
  categories: [...commercialLabels.keys()],
  ...rules,
}
process.stdout.write(JSON.stringify(metadata, null, 2).slice(0, -2) + ',\n  "rings": [\n')
process.stdout.write(rings.map(group => '    ' + JSON.stringify(group)).join(',\n'))
process.stdout.write('\n  ]\n}\n')
