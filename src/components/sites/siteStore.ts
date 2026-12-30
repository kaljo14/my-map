import http from '@/api/httpClient'
import { validRow, visibleSite, type SiteRow } from './site'

const path = '/api/retail-sites'
const localKey = 'lonctus.retail-sites.v1.local-guest'
export const localMode = import.meta.env?.VITE_LOCAL_GUEST === true
export class SiteError extends Error {}
export class IdentityError extends Error {}

async function responseData(response: Response, owner: string) {
  if ([401, 403].includes(response.status)) throw new IdentityError()
  if (response.status === 409) throw new SiteError('This site changed elsewhere. Reopen it before editing again.')
  if (response.status === 422) throw new SiteError('Site limit reached.')
  if (!response.ok) throw Error()
  const envelope = await response.json()
  if (!owner || envelope.account !== owner) throw new IdentityError()
  return envelope.result
}

function guest(owner: string) {
  if (!owner) throw new IdentityError()
  return localMode && owner === 'local-guest'
}

export async function fetchSites(owner: string) {
  const stored = guest(owner)
    ? JSON.parse(localStorage.getItem(localKey) ?? '[]')
    : await responseData(await http.get(path, AbortSignal.timeout(12000)), owner)
  if (!Array.isArray(stored)) throw Error()
  const rows: SiteRow[] = stored.filter((row) => {
    try {
      return validRow(row) && row.revision > 0
    } catch {
      return false
    }
  })
  // An out-of-scope site is still readable. Keep it in the owner's storage
  // and out of every site picker, comparison and archived-site count.
  return { rows: rows.filter((row) => visibleSite(row.data)), unreadable: stored.length - rows.length }
}

export async function saveSite(owner: string, row: SiteRow): Promise<SiteRow> {
  if (!validRow(row) || !visibleSite(row.data)) throw new SiteError('Check the site name, evidence, visits and costs.')
  if (new TextEncoder().encode(JSON.stringify(row.data)).length > 65536)
    throw new SiteError('Site too large. Shorten your notes.')
  if (guest(owner)) {
    // Preserve unrecognized document versions. Read and write in the same turn.
    const stored = JSON.parse(localStorage.getItem(localKey) ?? '[]')
    if (!Array.isArray(stored)) throw Error()
    const old = stored.find((v) => v?.id === row.id)
    if ((old?.revision ?? 0) !== row.revision)
      throw new SiteError('This site changed elsewhere. Reopen it before editing again.')
    if (!old && stored.length >= 200) throw new SiteError('Site limit reached.')
    const next = { ...row, revision: row.revision + 1, updatedAt: new Date().toISOString() }
    localStorage.setItem(localKey, JSON.stringify([next, ...stored.filter((v) => v !== old)]))
    return next
  }
  const { id, revision, data } = row
  const next = await responseData(
    await http.post(path, { account: owner, id, revision, data }, AbortSignal.timeout(12000)),
    owner,
  )
  if (!validRow(next) || !visibleSite(next.data) || next.id !== id || next.revision !== revision + 1) throw Error()
  return next as SiteRow
}
