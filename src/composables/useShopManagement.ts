import { wording } from './businessEvidence'
import { tr } from '@/language'
import { ref } from 'vue';
import PlacesAPI, { type Place } from '@/api/places';

export interface ShopLocation {
    place_id: string;
    lat: number;
    lng: number;
    name: string;
    timestamp: number;
}

export function useShopManagement(fetchPlaces: () => Promise<void>) {
    const showShopModal = ref(false);
    const newShopPin = ref<{ lat: number, lng: number } | null>(null);
    const newShopName = ref("");
    const userAddedShops = ref<ShopLocation[]>([]);
    const isAddShopMode = ref(false);

    const showDeleteConfirm = ref(false);
    const shopToDelete = ref<Place | null>(null);

    const toggleAddShopMode = () => {
        isAddShopMode.value = !isAddShopMode.value;
        if (!isAddShopMode.value) {
            newShopPin.value = null;
            showShopModal.value = false;
        }
    };

    const onMapClick = (location: { lat: number; lng: number }) => {
        if (!isAddShopMode.value) return;
        newShopPin.value = { lat: location.lat, lng: location.lng };
        newShopName.value = "";
        showShopModal.value = true;
    };

    const cancelAddShop = () => {
        showShopModal.value = false;
        newShopPin.value = null;
        isAddShopMode.value = false;
    };

    const saveShop = async () => {
        if (!newShopPin.value) return;

        try {
            const saved = await PlacesAPI.createPlace({
                name: newShopName.value.trim() || wording('Unnamed barbershop', 'Бръснарница без име'),
                lat: newShopPin.value.lat,
                lng: newShopPin.value.lng,
                address: "",
                business_status: "OPERATIONAL",
                rating: 0,
                category: "barbershop",
            });

            userAddedShops.value.push({ ...saved, timestamp: Date.now() });
            await fetchPlaces();
        } catch (error) {
            console.error("Failed to save place:", error);
            alert(tr("Failed to save. Please try again."));
            return;
        }

        showShopModal.value = false;
        newShopPin.value = null;
        isAddShopMode.value = false;
    };

    const confirmDelete = (shop: Place) => {
        shopToDelete.value = shop;
        showDeleteConfirm.value = true;
    };

    const cancelDelete = () => {
        showDeleteConfirm.value = false;
        shopToDelete.value = null;
    };

    const deleteBarbershop = async () => {
        if (!shopToDelete.value) return;

        try {
            const id = shopToDelete.value.place_id;
            await PlacesAPI.deletePlace(id);
            userAddedShops.value = userAddedShops.value.filter(shop => shop.place_id !== id);
            await fetchPlaces();
            showDeleteConfirm.value = false;
            shopToDelete.value = null;
        } catch (error) {
            console.error('Failed to delete place:', error);
            alert(tr('Failed to delete. Please try again.'));
        }
    };

    return {
        showShopModal,
        newShopPin,
        newShopName,
        userAddedShops,
        isAddShopMode,
        showDeleteConfirm,
        shopToDelete,
        toggleAddShopMode,
        onMapClick,
        cancelAddShop,
        saveShop,
        confirmDelete,
        cancelDelete,
        deleteBarbershop,
    };
}
