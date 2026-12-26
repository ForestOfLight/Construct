import { describe, it, expect } from 'vitest';
import { system } from '@minecraft/server';
import { LoadedArea } from '../../../../../../packs/BP/scripts/classes/Render/preview/LoadedArea.js';

function dimensionLoadedUpTo(maxX) {
    return { maxX, isChunkLoaded(location) { return location.x < this.maxX; } };
}

describe('LoadedArea', () => {
    it('only blocks close to a chunk that is not loaded are near the edge', () => {
        const area = new LoadedArea();
        const dimension = dimensionLoadedUpTo(160);
        expect(area.isNearEdge(dimension, { x: 100, y: 0, z: 0 })).toBe(false);
        expect(area.isNearEdge(dimension, { x: 150, y: 0, z: 0 })).toBe(true);
    });

    it('notices when more is loaded', () => {
        system.currentTick = 100;
        const area = new LoadedArea();
        const dimension = dimensionLoadedUpTo(160);
        expect(area.isNearEdge(dimension, { x: 150, y: 0, z: 0 })).toBe(true);
        dimension.maxX = 1000;
        system.currentTick = 200;
        expect(area.isNearEdge(dimension, { x: 150, y: 0, z: 0 })).toBe(false);
    });
});
