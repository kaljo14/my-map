import { tr, regionalLocale } from '@/language'
import { districtKey, districtMatches } from './districts';
import { checkPortalListings, checkPortalPin } from './portalPins';
import { commercialLabels } from './commercialLabels'
import httpClient from './httpClient';

const ENDPOINT = '/api/adres-locations';

export type Portal = 'address' | 'bgproperties' | 'home2u' | 'imoti' | 'imot';
export const portalName = (source?: Portal) => source === 'imot' ? 'Imot.bg' : source === 'imoti' ? 'Imoti.bg' : source === 'home2u' ? 'Home2U' : source === 'bgproperties' ? 'BulgarianProperties' : 'Address.bg';

interface Terms {
    price_from?: boolean;
    area_max_sqm?: number | null;
    vat?: 'included' | 'excluded' | 'unknown';
    price_eur?: number | null;
    price_usd?: number | null;
    area_sqm?: number | null;
}

export function rentLabel(o: Terms & { baseline?: boolean; lifecycle?: string }, sale = false) {
    if (o.price_usd != null) return '$' + o.price_usd.toLocaleString(regionalLocale.value) + (sale ? '' : tr('/mo'));
    if (o.price_eur == null && (o.baseline || o.lifecycle === 'historical')) return tr('Price unknown');
    return o.price_eur == null ? tr('On request') : (o.price_from ? tr('From ') : '') + '€' + o.price_eur.toLocaleString(regionalLocale.value) + (sale ? '' : tr('/mo'));
}

export function areaLabel(o: Terms) {
    if (!o.area_sqm) return '';
    return o.area_sqm + (o.area_max_sqm ? '–' + o.area_max_sqm : '') + tr(' m²');
}

// Match the market analytics buckets: full 24-hour periods between confirmed
// sightings of this ad. The last sighting can predate the latest portal scan.
export function timeOnMarket(offer: Pick<AdresLocation, 'first_seen' | 'scraped_at'>) {
    const first = Date.parse(offer.first_seen ?? '');
    const last = Date.parse(offer.scraped_at ?? '');
    const days = Math.floor((last - first) / 86_400_000);
    const prefix = tr('Time on market') + ' · ';
    if (!Number.isFinite(days) || days < 0) return { label: prefix + tr('No data'), firstSeen: null };
    let duration = tr('Seen once');
    if (first !== last) {
        duration = days === 0 ? tr('Under 1 day tracked') :
            days.toLocaleString(regionalLocale.value) + ' ' + tr(days === 1 ? 'day tracked' : 'days tracked');
    }
    return { label: prefix + duration, firstSeen: offer.first_seen };
}

export function category(o: Pick<AddressOffer, 'property_type'>) {
    if (/^(къща|къщи|къща\/вила|вила|етаж от къща|houses?|villas?)$/iu.test(o.property_type?.trim() ?? '')) return 'Houses';
    const types: Record<string, string> = {
        'Едностаен апартамент': 'Studio', 'Двустаен апартамент': '1-bedroom apartment',
        'Тристаен апартамент': '2-bedroom apartment', '1-bedroom apartments': '1-bedroom apartment',
        'Четиристаен апартамент': '3-bedroom apartment', '3-bedroom apartments': '3-bedroom apartment',
        'Многостаен апартамент': 'Large apartment', 'Многостаен': 'Large apartment',
        '2-bedroom apartments': '2-bedroom apartment', 'Large apartments': 'Large apartment',
        'Магазин': 'Shop', 'Офис': 'Office', Offices: 'Office',
        'Цех/Склад': 'Workshop / warehouse', 'Парцел/Терен': 'Land', 'Офис Сграда/Търговски център': 'Commercial building' };
    return types[o.property_type ?? ''] ?? o.property_type ?? 'Other';
}

export function listingMatches(o: AddressOffer, search: string) {
    const query = search.trim().toLowerCase();
    if (!query || districtMatches(o.neighborhood ?? '', query)) return true;
    const type = category(o);
    if (type === 'Houses' && category({ property_type: query }) === type) return true;
    return [type, o.property_type, o.neighborhood, o.offer_id, o.address_text].join(' ').toLowerCase().includes(query);
}

export interface RentPoint extends Terms {
    observed_at: string;
    price_eur: number | null;
    price_per_sqm: number | null;
    area_sqm: number | null;
    baseline: boolean;
}

// Most recent comparable period on this source ad. Available on detail reads only.
export interface AskingPeriod {
    first_at: string;
    last_at: string;
    first_eur: number;
    last_eur: number;
    first_cut_at: string | null;
    cuts: number;
    rises: number;
}

export interface Candidate {
    building_id: string;
    address?: string;
    lat: number;
    lng: number;
    distance: number;
    covers: boolean;
}
export interface Resolution {
    status: 'land' | 'unlocated' | 'approximate' | 'needs_review' | 'building_confirmed' | 'unit_confirmed';
    version: string;
    fingerprint: string;
    revision: number;
    building_id?: string;
    unit_id?: string;
    address?: string;
    lat?: number;
    lng?: number;
    shared: boolean;
    rejected: number;
    candidates: Candidate[];
}
export function locationLabel(r: Resolution) {
    switch (r.status) {
        case 'building_confirmed': return tr('Confirmed building');
        case 'unit_confirmed': return tr('Confirmed unit');
        case 'needs_review': return r.candidates.length + (r.candidates.length === 1 ? tr(' possible building') : tr(' possible buildings'));
        case 'land': return tr('Land · no building');
        case 'unlocated': return tr('Location unknown');
        case 'approximate': return tr('Approximate pin · no nearby match');
    }
}
// This shortlist is for the building overview only. Never assign these
// offers to a unit or include them in the confirmed count.
export function nearbyOffers(offers: AddressOffer[], key: {version:string; building_id:string}) {
    return offers.flatMap(offer => {
        const r = offer.resolution;
        if (!r || r.version !== key.version || r.status !== 'needs_review') return [];
        const candidate = r.candidates.find(c => c.building_id === key.building_id);
        return candidate ? [{offer,candidate}] : [];
    }).sort((a,b) => Number(b.candidate.covers) - Number(a.candidate.covers)
        || a.candidate.distance - b.candidate.distance || a.offer.offer_id - b.offer.offer_id);
}

export function hasMapPin(o: AddressOffer) {
    const r = o.resolution;
    return (o.lat != null && o.lng != null) || !!(r?.building_id && r.lat != null && r.lng != null);
}

export function mapOffer(o: AddressOffer): AdresLocation | undefined {
    const r = o.resolution;
    if (r?.building_id && r.lat != null && r.lng != null) {
        return {...o, lat:r.lat, lng:r.lng, originalPin:o.lat != null && o.lng != null ? {lat:o.lat,lng:o.lng} : null};
    }
    return o.lat != null && o.lng != null ? {...o,lat:o.lat,lng:o.lng} : undefined;
}

const photoPaths: Record<Exclude<Portal, 'imot'>, string> = {
    address: 'https://address.bg/storage/uploads/offers/',
    bgproperties: 'https://static.bulgarianproperties.com/property-images/',
    imoti: 'https://imoti.bg/assets/offers/',
    home2u: 'https://home2u.skyholding.media/',
};

export function offerImage(offer: Pick<AdresLocation, 'source' | 'image_url'>): string {
    const { source, image_url: url } = offer;
    if (source === 'imot') {
        return typeof url === 'string' && /^https:\/\/(?:imotstatic[1-4]|cdn3)\.focus\.bg\/imot\/photosimotbg\/[12]\/[0-9]+\/(?:\/?big1?\/)?[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/.test(url) ? url : '';
    }
    if (!source || typeof url !== 'string' || !Object.hasOwn(photoPaths, source)) return '';
    const prefix = photoPaths[source];
    if (!url.startsWith(prefix) || url.includes('..') || url.length > 2048) return '';
    const file = url.slice(prefix.length);
    if (source === 'imoti' && !/^(small|large)\//.test(file)) return '';
    if (source === 'home2u' && !/^\d{4}\/\d{2}\//.test(file)) return '';
    return /^[a-z0-9_/%().+-]+\.(jpe?g|webp|png|avif)$/i.test(file) ? url : '';
}

export function offerImages(offer: Pick<AdresLocation, 'source' | 'image_url' | 'image_urls'>) {
    const urls = Array.isArray(offer.image_urls) ? offer.image_urls : [];
    return [...new Set([offer.image_url, ...urls].map(image_url =>
        offerImage({ source: offer.source, image_url })).filter(Boolean))];
}

export async function listingPhotos(offer: AddressOffer, sale: boolean, oblast: boolean, signal: AbortSignal) {
    const query = new URLSearchParams({ view: 'photos', offer_source: offer.source ?? 'address', offer: String(offer.offer_id) });
    if (oblast) query.set('region', 'oblast');
    const response = await httpClient.get('/api/' + (sale ? 'sale' : 'rental') + '-offers?' + query, signal);
    if (!response.ok) throw Error('Gallery unavailable');
    return offerImages({ source: offer.source, image_urls: await response.json() });
}

export interface DuplicateShop {
    source: Portal;
    offer_id: number;
    url: string;
    area_sqm: number;
    price_eur: number;
    floor: number | null;
    vat: 'included' | 'excluded' | 'unknown';
    first_seen?: string | null;
    scraped_at: string;
    evidence: 'same_terms' | 'same_floor' | 'nearby_pins';
    distance_m: number | null;
}

type ReviewField<T> =
    | { status: 'structured' | 'text'; value: T }
    | { status: 'absent' | 'ambiguous' | 'conflict' | 'unparsed' };

// These fields are dated observations on the detail page. They are never
// part of Terms, an asking price, a map point or a saved site.
interface CommercialEvidence {
    source: 'imot_detail';
    rule: 'imot-commercial-v1';
    checked_at: string;
    observation_id: string;
    review_only: true;
    street_label?: string;
    street_dataset?: string;
    attributes?: {
        storeys?: number;
        gas?: boolean;
        tec?: 'yes' | 'no' | 'local';
        construction?: 'brick' | 'panel' | 'epk' | 'pk' | 'timber' | 'metal';
        year?: number;
        commissioning?: [number, number];
    };
    floor: ReviewField<number>;
    vat: ReviewField<'included' | 'excluded' | 'not_charged'>;
}

export interface AdresLocation extends Terms {
    commercial_evidence?: CommercialEvidence | null;
    street_clue?: {kind: 'ul' | 'bul' | 'pl'; name: string; source: 'imot_url'} | null;
    possible_duplicates?: DuplicateShop[];
    reposts?: string[] | null;
    other_listings?: { source: Portal; url: string; offer_id: number }[] | null;
    image_url?: string | null;
    image_urls?: string[] | null;
    resolution?: Resolution;
    originalPin?: {lat:number;lng:number} | null;
    source?: Portal;
    lifecycle?: 'active' | 'historical' | 'withdrawn';
    history?: RentPoint[];
    asking?: AskingPeriod | null;
    offer_id: number;
    url: string;
    property_type?: string;
    neighborhood?: string;
    price_per_sqm?: number | null;
    floor?: number;
    address_text?: string;
    description?: string;
    lat: number;
    lng: number;
    geo_source?: string;
    hiddenPin?: string;
    first_seen?: string | null;
    scraped_at?: string;
    missing_count?: number;
}

export type AddressOffer = Omit<AdresLocation, 'lat' | 'lng'> & {
    lat: number | null;
    lng: number | null;
};

// A review hint only. Portal pins may be approximate, so never merge rows.
export function possibleMatch(a: AddressOffer, b: AddressOffer) {
    if (!a.source || !b.source || a.source === b.source || a.lat == null || a.lng == null ||
        b.lat == null || b.lng == null || !a.area_sqm || !b.area_sqm || a.area_max_sqm || b.area_max_sqm ||
        !a.property_type || category(a) !== category(b) ||
        (a.floor != null && b.floor != null && a.floor !== b.floor)) return false;
    const metres = Math.hypot((a.lat - b.lat) * 111000, (a.lng - b.lng) * 81900);
    return metres <= 100 && Math.abs(a.area_sqm - b.area_sqm) <= 0.03 * Math.min(a.area_sqm, b.area_sqm);
}

// A detail fetched after the list can still veto a previously computed
// hint. It cannot create a pair or supply a missing floor or price.
export function conflictsWithDetail(a: AddressOffer, b: AddressOffer) {
    for (const o of [a, b]) {
        const { floor, vat } = o.commercial_evidence ?? {}
        if (floor?.status === 'conflict' || vat?.status === 'conflict' ||
            (vat?.status === 'structured' && [a, b].some(x => vat.value !== x.vat)) ||
            (floor?.status === 'structured' && [a, b].some(x => x.floor != null && x.floor !== floor.value))) return true
    }
    return false
}

// The loaded inventory can be a single page or viewport. Never present
// two ads from the same portal as cross-portal commercial evidence.
export function allowsLocalReview(a: AddressOffer, b: AddressOffer) {
    const kind = category(a)
    if (!commercialLabels.has(kind)) return true
    if (!a.source || !b.source || a.source === b.source || kind !== category(b)) return false
    const district = districtKey(a.neighborhood ?? '')
    if (!district || ['sofia', 'sofiya', 'grsofia', 'grsofiya'].includes(district) || district !== districtKey(b.neighborhood ?? '')) return false
    if (!a.price_eur || a.price_eur <= 0 || a.price_eur !== b.price_eur ||
        !a.area_sqm || a.area_sqm <= 0 || a.area_sqm !== b.area_sqm ||
        !Number.isFinite(a.area_sqm) || !Number.isFinite(a.price_eur)) return false
    if ((a.vat ?? 'unknown') !== (b.vat ?? 'unknown') || (a.floor != null && b.floor != null && a.floor !== b.floor)) return false
    for (const o of [a, b]) {
        if (o.hiddenPin || o.missing_count || (o.lifecycle && o.lifecycle !== 'active') || o.other_listings?.length ||
            o.price_from || o.price_usd != null || o.area_max_sqm != null) return false
        if ((o.lat == null) !== (o.lng == null) || (o.floor != null && !Number.isInteger(o.floor)) ||
            (o.vat != null && !['included', 'excluded', 'unknown'].includes(o.vat))) return false
    }
    if (a.lat != null && b.lat != null && !possibleMatch(a, b)) return false
    if (conflictsWithDetail(a, b)) return false
    if (kind === 'Shop') {
        // The shop detail API checks for a third ad across the whole
        // city. A local list must never recreate a rejected suggestion.
        const listed = (o: AddressOffer, other: AddressOffer) => o.possible_duplicates?.some(d =>
            d.source === other.source && d.offer_id === other.offer_id && d.url === other.url &&
            d.area_sqm === other.area_sqm && d.price_eur === other.price_eur && d.vat === other.vat &&
            (d.floor ?? null) === (other.floor ?? null) &&
            (!d.scraped_at || !other.scraped_at || Date.parse(d.scraped_at) === Date.parse(other.scraped_at)))
        const left = listed(a, b), right = listed(b, a)
        return (left === true || right === true) && left !== false && right !== false
    }
    return (a.vat === 'included' || a.vat === 'excluded') ||
        (a.floor != null && a.floor === b.floor) || possibleMatch(a, b)
}

// Restrict candidate pairs to adjacent 100 m cells before the exact distance check.
export function matchListings(offers: AddressOffer[], selected?: ReadonlySet<string>) {
    const cells = new Map<string, AddressOffer[]>();
    const selectedCells = new Map<string, AddressOffer[]>();
    const selectedTerms = new Map<string, AddressOffer[]>();
    const keyOf = (o: AddressOffer) => o.source + ':' + o.offer_id;
    const links = new Map<string, AddressOffer[]>();
    const commercial = new Map<string, AddressOffer | null>()
    function link(a: AddressOffer, b: AddressOffer) {
        const key = keyOf(a);
        if (commercialLabels.has(category(a))) {
            const other = commercial.get(key)
            commercial.set(key, other === undefined || (other && keyOf(other) === keyOf(b)) ? b : null)
            return
        }
        if (selected && !selected.has(key)) return;
        const list = links.get(key) ?? [];
        list.push(b);
        links.set(key, list);
    }
    function addToBucket(index: Map<string, AddressOffer[]>, id: string, offer: AddressOffer) {
        const bucket = index.get(id) ?? [];
        bucket.push(offer);
        index.set(id, bucket);
    }
    // Imot.bg and Imoti.bg have no pins. Use exact comparable terms for a review hint only.
    const terms = new Map<string, AddressOffer[]>();
    for (const a of offers) {
        // Count competing ads even when only one side is visible.
        const requested = !selected || selected.has(keyOf(a)) || commercialLabels.has(category(a));
        if (a.neighborhood && a.area_sqm && a.price_eur && !a.area_max_sqm && !a.price_from && a.property_type) {
            const district = districtKey(a.neighborhood);
            const id = JSON.stringify([district, category(a), a.area_sqm, a.price_eur]);
            const bucket = terms.get(id) ?? [];
            for (const b of requested ? bucket : selectedTerms.get(id) ?? []) {
                if (district && (a.source !== b.source || a.source === 'imot') &&
                    (a.source === 'imot' || b.source === 'imot' || a.source === 'imoti' || b.source === 'imoti') &&
                    (commercialLabels.has(category(a)) || a.floor == null || b.floor == null || a.floor === b.floor)) {
                    link(a, b);
                    link(b, a);
                }
            }
            bucket.push(a);
            terms.set(id, bucket);
            if (selected && requested) addToBucket(selectedTerms, id, a);
        }
        if (a.lat == null || a.lng == null || !a.area_sqm || a.area_max_sqm) continue;
        const x = Math.floor(a.lng * 819);
        const y = Math.floor(a.lat * 1110);
        const kind = category(a);
        for (let i = x - 1; i <= x + 1; i++) {
            for (let j = y - 1; j <= y + 1; j++) {
                for (const b of (requested ? cells : selectedCells).get(kind + ':' + i + ':' + j) ?? []) {
                    if (possibleMatch(a, b)) {
                        link(a, b);
                        link(b, a);
                    }
                }
            }
        }
        const key = kind + ':' + x + ':' + y;
        addToBucket(cells, key, a);
        if (selected && requested) addToBucket(selectedCells, key, a);
    }
    for (const [key, other] of commercial) {
        if (!other || (selected && !selected.has(key))) continue
        const subject = commercial.get(keyOf(other))
        if (subject && keyOf(subject) === key && allowsLocalReview(subject, other)) links.set(key, [other])
    }
    return links;
}

export function rentChange(o: AddressOffer) {
    const [current, previous] = o.history ?? [];
    if (!current || !previous || current.price_from !== previous.price_from ||
        (current.vat !== previous.vat && previous.vat !== 'unknown' && current.vat !== 'unknown') || current.price_eur == null || !previous.price_eur) return null;
    const delta = Math.round((current.price_eur - previous.price_eur) * 100) / 100;
    const percent = Math.abs(delta / previous.price_eur * 100);
    return {
        delta,
        label: delta === 0 ? tr('Unchanged') :
            (delta > 0 ? '↑ ' : '↓ ') + (percent < 0.1 ? '<0.1' : percent.toFixed(1)) + '%',
        areaChanged: previous.area_sqm !== current.area_sqm || previous.area_max_sqm !== current.area_max_sqm,
        previous,
    };
}

export function sofiaDate(value: string) {
    return new Date(value).toLocaleString(regionalLocale.value, {
        timeZone: 'Europe/Sofia', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}

export function addressLink(url: string, oblast = false) {
    if (oblast && /^https:\/\/www\.imot\.bg\/obiava-1[a-z][0-9]{15}-prodava-[a-z0-9-]+-oblast-sofiya-[a-z0-9-]+$/.test(url)) return url;
    if (oblast && /^https:\/\/imoti\.bg\/продажби\/[\p{L}0-9_-]+\/софия-област\/[\p{L}0-9_-]+-[1-9][0-9]*\.htm$/u.test(url)) return url;
    if (oblast && /^https:\/\/www\.bulgarianproperties\.com\/[A-Za-z0-9_()-]+_in_Bulgaria\/AD[0-9]+BG_[A-Za-z0-9_()-]+_for_sale_(?:near_Sofia|in_[A-Za-z_]+)\.html$/.test(url)) return url;
    if (/^https:\/\/www\.imot\.bg\/obiava-(?:1[a-z][0-9]{15}-prodava|2[a-z][0-9]{15}-dava-pod-naem)-[a-z0-9-]+-grad-sofiya(?:-[a-z0-9-]+)?$/.test(url)) return url;
    if (/^https:\/\/imoti\.bg\/(?:наеми|продажби)\/[\p{L}0-9_-]+\/софия\/[\p{L}0-9_-]+-[1-9][0-9]*\.htm$/u.test(url)) return url;
    if (/^https:\/\/home2u\.bg\/en\/property\/(?:[a-z0-9-]|%[89a-fA-F][0-9a-fA-F])+\/$/.test(url)) return url;
    if (/^https:\/\/www\.bulgarianproperties\.com\/[A-Za-z0-9_()-]+_in_Bulgaria\/AD[0-9]+BG_[A-Za-z0-9_()-]+_for_(rent|sale)_in_Sofia\.html$/.test(url)) return url;
    return /^https:\/\/address\.bg\/[\p{L}0-9_-]*offer[0-9]+\/?$/u.test(url) ? url : undefined;
}

interface ListingsSnapshot {
    scan_status?: Partial<Record<Portal, string>> | null;
    clocks: Record<Portal, string | null>;
    observed_at: string | null;
    offers: AddressOffer[];
    archive: AddressOffer[];
    unplaced?: number;
}

export class ListingsRequestError extends Error {
    readonly status: number;

    constructor(status: number) {
        super('Listings unavailable');
        this.status = status;
    }
}

class AdresLocationsAPI {
    async current(sale = false, signal?: AbortSignal, view: 'map' | 'unplaced' | 'full' = 'map') {
        const path = sale
            ? '/api/sale-offers' + (view === 'full' ? '' : '?view=' + view)
            : '/api/rental-offers' + (import.meta.env.VITE_CADASTRE_ENABLED === '1' ? '?cadastre=1' : '');
        const response = await httpClient.get(path, signal);
        if (!response.ok) throw new ListingsRequestError(response.status);
        const snapshot: ListingsSnapshot = await response.json();
        return {
            ...checkPortalListings(snapshot),
            complete: !response.headers.get('X-Sale-Offers-View'),
        };
    }

    async getListings(signal?: AbortSignal): Promise<AddressOffer[]> {
        const response = await httpClient.get(ENDPOINT, signal);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        return (data ?? []).map((o: AddressOffer) => checkPortalPin(o));
    }
}

export default new AdresLocationsAPI();
