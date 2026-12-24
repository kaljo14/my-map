import httpClient from './httpClient';


export interface MetroLineProperties {
    route_color: string;
    route_short_name: string;
    route_long_name?: string;
    shape_id: string;
    revision: string;
    service_date: string;
}

export interface MetroFeature {
    type: "Feature";
    properties: MetroLineProperties;
    geometry: {
        type: "LineString";
        coordinates: number[][];
    };
}

export interface MetroFeatureCollection {
    type: "FeatureCollection";
    features: MetroFeature[];
}

export interface MetroStopProperties {
    revision?: string;
    service_date?: string;
    line: string;
    route_color: string;
    route_text_color: string;
    stop_id: string;
    stop_name: string;
}

export interface MetroStopFeature {
    type: "Feature";
    properties: MetroStopProperties;
    geometry: {
        type: "Point";
        coordinates: [number, number]; // [lng, lat]
    };
}

export interface MetroStopFeatureCollection {
    type: "FeatureCollection";
    features: MetroStopFeature[];
}

export interface TransitStopProperties {
    stop_id: string;
    stop_name: string;
    stop_type: string; // "bus" | "tram" | "trolleybus" | "other"
}

export interface TransitStopFeature {
    type: "Feature";
    properties: TransitStopProperties;
    geometry: {
        type: "Point";
        coordinates: [number, number];
    };
}

export interface TransitStopFeatureCollection {
    type: "FeatureCollection";
    features: TransitStopFeature[];
}

class MetroAPI {
    /**
     * Fetches metro line shapes
     */
    async getMetroShapes(): Promise<MetroFeatureCollection> {
        const response = await httpClient.get('/api/metro/shapes');

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        return await response.json();
    }

    /**
     * Fetches metro stops
     */
    async getMetroStops(): Promise<MetroStopFeatureCollection> {
        const response = await httpClient.get('/api/metro/stops', AbortSignal.timeout(15000));

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        return await response.json();
    }

    /**
     * Fetches transit stops (bus, tram, trolleybus)
     */
    async getTransitStops(): Promise<TransitStopFeatureCollection> {
        const response = await httpClient.get('/api/metro/transit-stops');

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        return await response.json();
    }
}

export default new MetroAPI();
