import { reactive, toRef, computed } from 'vue';
import { usePlaces } from './usePlaces';
import { usePolygonFilter } from './usePolygonFilter';

export interface PlaceTypeConfig {
    category: string;
    emoji: string;
    labelKey: string;
    markerClass: string;
    clusterColor: string;
    defaultVisible?: boolean;
}

export const PLACE_TYPES: PlaceTypeConfig[] = [
    { category: 'grocery store', emoji: 'shopping_cart',   labelKey: 'showGroceryStores',  markerClass: 'grocery-marker',    clusterColor: '#7bc96f', defaultVisible: true },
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
            visible: config.defaultVisible ?? false,
            filteredPlaces: polygonFilteredPlaces,
            fetchPlaces: places.fetchPlaces,
            filters: places.filters,
            availableServices: places.availableServices,
            averageRating: places.averageRating,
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
        if (inst) inst.visible = !inst.visible;
    };

    // Shared filter state comes from the primary (first) instance
    const primary = instances[0]!;

    const groceryInst = instances.find(i => i.config.category === 'grocery store');
    const groceryTagFilters = groceryInst
        ? toRef(groceryInst as Record<string, any>, 'selectedTagFilters')
        : toRef({ selectedTagFilters: ['big-chains'] as string[] }, 'selectedTagFilters');

    const toggleGroceryTagFilter = (tag: string) => {
        if (!groceryInst) return;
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
        averageRating: computed(() => {
            let count = 0;
            let total = 0;
            for (const instance of instances) {
                if (!instance.visible) continue;
                count += instance.filteredPlaces.length;
                for (const place of instance.filteredPlaces) total += place.rating || 0;
            }
            return count ? total / count : 0;
        }),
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
