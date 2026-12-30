import { businessSelector } from '@/businessSelector'
import { commercialKind } from './commercialListings'

// Manual retail has no category field. Reject unmistakable housing titles
// without treating street names, addresses or notes as a property category.
const listingPrefix = /^(?:for (?:rent|sale)|продава|под наем|дава под наем)(?!\p{L})\s*[:–-]?\s*/iu
const apartment = /^(?:(?:\d+|one|two|three|four)[ -]?bedroom|(?:studio |large |residential )?apartments?)\b/iu
const otherHousing = /^(?:houses?|villas?|flats?|studio|residential)(?:$|\s*[·:–-]| for (?:sale|rent)\b| in )/iu
const bgHousing =
  /^(?:апартамент[аи]?|жилище|мезонет|гарсониера|(?:едно|дву|три|четири|много)стаен|[1-9][ -]?стаен|етаж от къща|къща(?! за гости)|вила)(?!\p{L})/iu

export function residentialTitle(value: string) {
  const title = value.trim().replace(listingPrefix, '')
  return apartment.test(title) || otherHousing.test(title) || bgHousing.test(title)
}

export function visibleRetailListing(item: { title: string; property_type?: string }, business = businessSelector) {
  if (!business) return true
  if (typeof item.title !== 'string' || residentialTitle(item.title)) return false
  return (
    item.property_type === undefined || (typeof item.property_type === 'string' && !!commercialKind(item.property_type))
  )
}
