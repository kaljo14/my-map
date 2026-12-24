import { reactive, toRef, computed } from 'vue';
import { usePlaces } from './usePlaces';
import { usePolygonFilter } from './usePolygonFilter';

export interface PlaceTypeConfig {
    category: string;
    emoji: string;
    labelKey: string;
    markerClass: string;
    clusterColor: string;
}

export const PLACE_TYPES: PlaceTypeConfig[] = [
    { category: 'grocery store', emoji: 'shopping_cart',   labelKey: 'showGroceryStores',  markerClass: 'grocery-marker',    clusterColor: '#7bc96f' },
    { category: 'barbershop',    emoji: 'content_cut',     labelKey: 'showBarbershops',   markerClass: 'barbershop-marker', clusterColor: '#d97757' },
    { category: 'gym',           emoji: 'fitness_center',  labelKey: 'showGyms',          markerClass: 'gym-marker',        clusterColor: '#5b8dd9' },
    { category: 'carwash',       emoji: 'directions_car',  labelKey: 'showCarwashes',      markerClass: 'carwash-marker',    clusterColor: '#4db89e' },
];

export function usePlacesManager(types: PlaceTypeConfig[] = PLACE_TYPES) {
    const polygonFilter = usePolygonFilter();
    const { activePolygon, isInsideActivePolygon } = polygonFilter;

    // Each instance is wrapped with reactive() so refs auto-unwrap in templates
    const instances = types.map(config => {
        const places = usePlaces(config.category);

        const polygonFilteredPlaces = computed(() => {
            const base = places.filteredPlaces.value;
            if (!activePolygon.value) return base;
            return base.filter(p => isInsideActivePolygon(p.lat, p.lng));
        });

        const inst = reactive({
            config,
            places: places.places,
            isLoading: places.isLoading,
            error: places.error,
            visible: false,
            filteredPlaces: polygonFilteredPlaces,
            fetchPlaces: places.fetchPlaces,
            filters: places.filters,
            availableServices: places.availableServices,
            selectedByUser: false,
            averageRating: computed(() => {
                const rated = polygonFilteredPlaces.value.filter(place => (place.rating ?? 0) > 0);
                if (!rated.length) return undefined;
                return rated.reduce((sum, place) => sum + (place.rating ?? 0), 0) / rated.length;
            }),
            resetFilters: places.resetFilters,
            selectedTagFilters: places.selectedTagFilters,
        });
        if (config.category === 'grocery store') {
            inst.selectedTagFilters = ['big-chains'];
        }
        return inst;
    });

    const fetchAll = () => Promise.all(instances.map(i => i.fetchPlaces()));

    const toggleVisible = (category: string) => {
        const inst = instances.find(i => i.config.category === category);
        if (!inst) return;
        inst.visible = !inst.visible;
        inst.selectedByUser = inst.visible;
    };

    // Shared filter state comes from the primary (first) instance
    const primary = instances[0]!;

    const groceryInst = instances.find(i => i.config.category === 'grocery store');
    const groceryTagFilters = groceryInst
        ? toRef(groceryInst as Record<string, any>, 'selectedTagFilters')
        : toRef({ selectedTagFilters: ['big-chains'] as string[] }, 'selectedTagFilters');

    const toggleGroceryTagFilter = (tag: string) => {
        if (!groceryInst) return;
        groceryInst.selectedByUser = true;
        const current: string[] = groceryInst.selectedTagFilters;
        if (tag === 'big-chains') {
            // big-chains is single-select: always replace
            groceryInst.selectedTagFilters = ['big-chains'];
        } else {
            // specific chain: multi-select, deselect big-chains
            const withoutBigChains = current.filter((t: string) => t !== 'big-chains');
            const idx = withoutBigChains.indexOf(tag);
            if (idx === -1) {
                withoutBigChains.push(tag);
            } else {
                withoutBigChains.splice(idx, 1);
            }
            // if nothing selected fall back to big-chains
            groceryInst.selectedTagFilters = withoutBigChains.length > 0 ? withoutBigChains : ['big-chains'];
        }
    };

    const resetFilters = () => {
        primary.resetFilters();
        if (groceryInst) groceryInst.selectedTagFilters = ['big-chains'];
        polygonFilter.clearPolygon();
    };

    return {
        instances,
        fetchAll,
        toggleVisible,
        filters: primary.filters,
        availableServices: primary.availableServices,
        resetFilters,
        groceryTagFilters,
        toggleGroceryTagFilter,
        // Polygon draw filter
        isDrawingMode: polygonFilter.isDrawingMode,
        drawingVertices: polygonFilter.drawingVertices,
        activePolygon: polygonFilter.activePolygon,
        startDrawing: polygonFilter.startDrawing,
        addVertex: polygonFilter.addVertex,
        finishDrawing: polygonFilter.finishDrawing,
        clearPolygon: polygonFilter.clearPolygon,
    };
}
