import { poiSource } from '@/composables/poiSnapshot'
import { API_CONFIG } from './config'

class TilesAPI {
    getMetroLineTileUrlTemplate(lineId: string, revision?: string): string {
        if (revision) return `${API_CONFIG.MARTIN_BASE_URL}/metro_network/{z}/{x}/{y}?revision=${encodeURIComponent(revision)}`;
        return `${API_CONFIG.MARTIN_BASE_URL}/metro_line_${lineId}/{z}/{x}/{y}`;
    }

    getOsmPoisTileUrlTemplate(): string {
        return `${API_CONFIG.MARTIN_BASE_URL}/${poiSource}/{z}/{x}/{y}`;
    }

    getSofiaPlanNeighborhoodsTileUrlTemplate(): string {
        return `${API_CONFIG.MARTIN_BASE_URL}/sofiaplan_neighborhoods_tiles/{z}/{x}/{y}`;
    }

    getSofiaPlanMetroCatchmentsTileUrlTemplate(): string {
        return `${API_CONFIG.MARTIN_BASE_URL}/sofiaplan_metro_catchments_tiles/{z}/{x}/{y}`;
    }
}

export default new TilesAPI()
