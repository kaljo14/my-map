// Feed with psql -X -At -f local/location-report.sql. Only aggregate counts go to stdout.
import { register } from 'node:module'
import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync } from 'node:fs'
register('../tests/source-loader.mjs', import.meta.url)
const { checkPortalPin } = await import('../src/api/portalPins.ts')
const { marketAreas } = await import('../src/api/marketAreas.ts')
const { boundaryNames } = await import('../src/api/listingDistricts.ts')

const [option, path] = process.argv.slice(2)
if (option && (!path || !['--save', '--compare'].includes(option))) throw Error('Use --save FILE or --compare FILE')
const before = option === '--compare' ? JSON.parse(readFileSync(path, 'utf8')) : null
const status = {}
const rows = new Map()
for await (const line of createInterface({ input: process.stdin })) {
  const [source, id, neighborhood, lng, lat, rule, decision] = JSON.parse(line)
  const key = source + ':' + id
  if (before && !Object.hasOwn(before, key)) continue
  const listing = checkPortalPin({ source: source.split('_')[0], neighborhood, lng, lat })
  const valid = listing.lat != null && listing.lng != null
  status[key] = valid
  for (const group of [source, source.endsWith('_sale') ? 'All sales' : 'All rentals']) {
    if (!rows.has(group)) rows.set(group, {
      active: 0, saved: 0, visible: 0, reviewed: 0, rejected: 0, gained: 0, lost: 0, unplaced: [],
    })
    const row = rows.get(group)
    row.active++
    if (lat != null) row.saved++
    if (valid) row.visible++
    else row.unplaced.push(listing)
    if (valid && rule) row.reviewed++
    if (decision === 'reject') row.rejected++
    if (before && valid && !before[key]) row.gained++
    if (before && !valid && before[key]) row.lost++
  }
}
if (!rows.size) throw Error('No matching active listings')
if (option === '--save') writeFileSync(path, JSON.stringify(status), { mode: 0o600, flag: 'wx' })
for (const [source, { unplaced, ...row }] of rows) {
  const areas = marketAreas(unplaced, boundaryNames)
  const areaOnly = [...areas.values()].reduce((sum, group) => sum + group.length, 0)
  console.log(JSON.stringify({ source, ...row, areaOnly, unmatched: unplaced.length - areaOnly,
    visiblePercent: +(100 * row.visible / row.active).toFixed(2) }))
}
