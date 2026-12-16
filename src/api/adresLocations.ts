import httpClient from './httpClient';

const ENDPOINT = '/api/adres-locations';

export interface RentPoint {
    observed_at: string;
    price_eur: number | null;
    price_per_sqm: number | null;
    area_sqm: number | null;
    baseline: boolean;
}

export interface AdresLocation {
    lifecycle?: 'active' | 'historical' | 'withdrawn';
    history?: RentPoint[];
    offer_id: number;
    url: string;
    property_type?: string;
    neighborhood?: string;
    area_sqm?: number;
    price_eur?: number;
    price_per_sqm?: number;
    floor?: number;
    address_text?: string;
    lat: number;
    lng: number;
    geo_source?: string;
    scraped_at?: string;
    missing_count?: number;
}

export type AddressOffer = Omit<AdresLocation, 'lat' | 'lng'> & {
    lat: number | null;
    lng: number | null;
};

export function rentChange(o: AddressOffer) {
    const [current, previous] = o.history ?? [];
    if (!current || !previous || current.price_eur == null || !previous.price_eur) return null;
    const delta = Math.round((current.price_eur - previous.price_eur) * 100) / 100;
    const percent = Math.abs(delta / previous.price_eur * 100);
    return {
        delta,
        label: delta === 0 ? 'Unchanged' :
            (delta > 0 ? '↑ ' : '↓ ') + (percent < 0.1 ? '<0.1' : percent.toFixed(1)) + '%',
        areaChanged: previous.area_sqm !== current.area_sqm,
        previous,
    };
}

export function sofiaDate(value: string) {
    return new Date(value).toLocaleString('en-GB', {
        timeZone: 'Europe/Sofia', day: 'numeric', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
}

export function addressLink(url: string) {
    return /^https:\/\/address\.bg\/[\p{L}0-9_-]*offer[0-9]+\/?$/u.test(url) ? url : undefined;
}

class AdresLocationsAPI {
    async current(): Promise<{ observed_at: string | null; offers: AddressOffer[]; archive: AddressOffer[] }> {
        const response = await httpClient.get('/api/local/address-offers');
        if (!response.ok) throw new Error('Address.bg listings unavailable');
        return response.json();
    }

    async getListings(): Promise<AdresLocation[]> {
        const response = await httpClient.get(ENDPOINT);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        return data ?? [];
    }
}

export default new AdresLocationsAPI();
