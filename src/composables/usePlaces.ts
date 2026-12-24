import { ref, computed } from 'vue';
import { chainFor, matchesBusiness, sourceTypes } from './businessEvidence';
import PlacesAPI, { type Place as ApiPlace } from '@/api/places';

export type Place = ApiPlace;

// Types to strip from the services list per category
const TYPE_EXCLUSIONS: Record<string, string[]> = {
    barbershop: ['point_of_interest', 'establishment'],
    gym: ['point_of_interest', 'establishment', 'gym', 'health', 'spa'],
    carwash: ['point_of_interest', 'establishment', 'car_wash'],
};
const DEFAULT_EXCLUSIONS = ['point_of_interest', 'establishment'];

function parsePlaceData(raw: any, category: string): Place {
    const parsedTypes = sourceTypes(raw.types);
    const parsedTags = sourceTypes(raw.tags);
    if (category === 'grocery store') {
        const chain = chainFor(raw.name ?? '', parsedTags);
        if (chain && !parsedTags.includes(chain)) parsedTags.push(chain);
    }

    const exclusions = TYPE_EXCLUSIONS[category] ?? DEFAULT_EXCLUSIONS;
    const services = parsedTypes
        ?.filter((t: string) => !exclusions.includes(t))
        .map((t: string) => t.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()))
        ?? [];

    return {
        ...raw,
        id: raw.place_id || raw.id,
        rating: Number.isFinite(raw.rating) && raw.rating > 0 && raw.rating <= 5 ? raw.rating : 0,
        user_ratings_total: raw.user_ratings_total || 0,
        price_level: raw.price_level || 0,
        price: raw.price_level || raw.price || 0,
        reviews: raw.user_ratings_total || raw.reviews || 0,
        services: services.length > 0 ? services : (raw.services || []),
        tags: parsedTags,
    };
}

export function usePlaces(category: string) {
    const places = ref<Place[]>([]);
    const isLoading = ref(true);
    const error = ref<string | null>(null);

    const filters = ref({
        minRating: 0,
        minReviews: 0,
        minPrice: null as number | null,
        maxPrice: null as number | null,
        services: [] as string[],
    });

    const selectedTagFilters = ref<string[]>([]);

    let loadingRequest = false;
    const fetchPlaces = async () => {
        if (loadingRequest) return;
        loadingRequest = true;
        try {
            isLoading.value = true;
            error.value = null;
            const data = await PlacesAPI.getPlaces(category);
            places.value = data.map(raw => parsePlaceData(raw, category));
        } catch (err) {
            console.error(`Failed to fetch ${category}s:`, err);
            error.value = `Failed to load ${category}s. Please try again later.`;
        } finally {
            loadingRequest = false;
            isLoading.value = false;
        }
    };

    const availableServices = computed(() => {
        const all = new Set<string>();
        places.value.forEach(p => (p.services || []).forEach(s => all.add(s)));
        return Array.from(all).sort();
    });

    const filteredPlaces = computed(() => {
        if (isLoading.value || error.value) return [];
        return places.value.filter(p => {
            if (!matchesBusiness(p, category, selectedTagFilters.value)) return false;
            if ((p.rating || 0) < filters.value.minRating) return false;
            if ((p.user_ratings_total || 0) < filters.value.minReviews) return false;
            if (filters.value.minPrice !== null && (p.price || 0) < filters.value.minPrice) return false;
            if (filters.value.maxPrice !== null && (p.price || 0) > filters.value.maxPrice) return false;
            if (filters.value.services.length > 0) {
                const hasService = filters.value.services.some(s => (p.services || []).includes(s));
                if (!hasService) return false;
            }
            return true;
        });
    });

    const averageRating = computed(() => {
        const rated = filteredPlaces.value.filter(p => (p.rating ?? 0) > 0);
        return rated.length ? rated.reduce((acc, p) => acc + (p.rating ?? 0), 0) / rated.length : 0;
    });

    const resetFilters = () => {
        filters.value = { minRating: 0, minReviews: 0, minPrice: null, maxPrice: null, services: [] };
        selectedTagFilters.value = [];
    };

    return {
        places,
        isLoading,
        error,
        filters,
        selectedTagFilters,
        fetchPlaces,
        availableServices,
        filteredPlaces,
        averageRating,
        resetFilters,
    };
}
