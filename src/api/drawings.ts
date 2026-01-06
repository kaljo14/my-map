

export interface DrawnLine {
    id: string;
    geojson: any;
    createdAt: string;
}

class DrawingAPI {
    /**
     * Saves a drawn line to the backend
     */
    async saveLine(geojson: any): Promise<DrawnLine> {
        // Mock implementation until backend is ready
        // In a real app, this would POST to an endpoint
        console.log('Saving line:', geojson);

        // Simulating API delay
        await new Promise(resolve => setTimeout(resolve, 500));

        const mockResponse: DrawnLine = {
            id: Math.random().toString(36).substr(2, 9),
            geojson: geojson,
            createdAt: new Date().toISOString()
        };

        // Persist to localStorage for demo purposes
        const existingdev = this.getLocalLines();
        existingdev.push(mockResponse);
        localStorage.setItem('my-map-drawn-lines', JSON.stringify(existingdev));

        return mockResponse;
    }

    /**
     * Retrieves all drawn lines
     */
    async getLines(): Promise<DrawnLine[]> {
        // Mock implementation
        // In a real app, this would GET from an endpoint
        await new Promise(resolve => setTimeout(resolve, 300));
        return this.getLocalLines();
    }

    /**
     * Helper to get lines from local storage
     */
    private getLocalLines(): DrawnLine[] {
        try {
            const lines = localStorage.getItem('my-map-drawn-lines');
            return lines ? JSON.parse(lines) : [];
        } catch (e) {
            console.error('Error reading lines from local storage', e);
            return [];
        }
    }

    /**
     * Delete a line
     */
    async deleteLine(id: string): Promise<void> {
        await new Promise(resolve => setTimeout(resolve, 300));
        const lines = this.getLocalLines().filter(l => l.id !== id);
        localStorage.setItem('my-map-drawn-lines', JSON.stringify(lines));
    }
}

export default new DrawingAPI();
