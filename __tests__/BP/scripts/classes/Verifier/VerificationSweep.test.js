import { describe, it, expect } from 'vitest';
import { VerificationSweep } from '../../../../../packs/BP/scripts/classes/Verifier/VerificationSweep.js';
import { VerificationGrid } from '../../../../../packs/BP/scripts/classes/Verifier/VerificationGrid.js';
import { CellFlags } from '../../../../../packs/BP/scripts/classes/Verifier/CellFlags.js';
import { KnownStateGrid } from '../../../../../packs/BP/scripts/classes/Verifier/KnownStateGrid.js';
import { BlockVerificationLevel } from '../../../../../packs/BP/scripts/classes/Enums/BlockVerificationLevel.js';

const ANCHOR = { dimensionId: 'minecraft:overworld', worldLocation: { x: 0, y: 0, z: 0 }, structureId: 'mystructure:house' };
const SKIPPED_FLAGS = CellFlags.pack(0, 0b111111);
const SILENT = { onCellVerified() {} };

function knownGridFor(bounds) {
    const knownGrid = new KnownStateGrid();
    knownGrid.syncAnchor(ANCHOR, bounds);
    return knownGrid;
}

function unloadedChunkError() {
    const error = new Error('unloaded');
    error.name = 'LocationInUnloadedChunkError';
    return error;
}

function createSweep({ bounds, knownGrid, levelAt, isUnloaded = () => false, grid = new VerificationGrid(bounds) }) {
    const cellVerifier = {
        verify(location) {
            if (isUnloaded(location))
                throw unloadedChunkError();
            return { verificationLevel: levelAt(location), flags: 0 };
        },
        flagsWhenSkipped: () => SKIPPED_FLAGS
    };
    return new VerificationSweep({
        bounds, knownGrid, cellVerifier, observer: SILENT,
        grid,
        origin: { x: 0, y: 0, z: 0 }
    });
}

function sweep(options) {
    Array.from(createSweep(options).run());
}

describe('VerificationSweep', () => {
    it('verified cells reach the known grid', () => {
        const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 1, z: 2 } };
        const knownGrid = knownGridFor(bounds);
        sweep({ bounds, knownGrid, levelAt: () => BlockVerificationLevel.NoMatch });
        for (const location of [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }])
            expect(knownGrid.get(location)).toBe(BlockVerificationLevel.NoMatch);
    });

    it('unloaded chunks keep their last known level', () => {
        const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 32, y: 1, z: 1 } };
        const knownGrid = knownGridFor(bounds);
        knownGrid.setLevel({ x: 20, y: 0, z: 0 }, BlockVerificationLevel.Match);
        sweep({
            bounds, knownGrid,
            levelAt: () => BlockVerificationLevel.Missing,
            isUnloaded: (location) => location.x >= 16
        });
        expect(knownGrid.get({ x: 5, y: 0, z: 0 })).toBe(BlockVerificationLevel.Missing);
        expect(knownGrid.get({ x: 20, y: 0, z: 0 })).toBe(BlockVerificationLevel.Match);
        expect(knownGrid.get({ x: 25, y: 0, z: 0 })).toBe(BlockVerificationLevel.Unknown);
    });

    it('skipped cells still hide the sides of their neighbors', () => {
        const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 32, y: 1, z: 1 } };
        for (const isUnloaded of [(location) => location.x >= 16, () => false]) {
            const grid = new VerificationGrid(bounds);
            const levelAt = (location) => location.x >= 16 ? BlockVerificationLevel.Skipped : BlockVerificationLevel.Missing;
            sweep({ bounds, grid, knownGrid: knownGridFor(bounds), levelAt, isUnloaded });
            expect(grid.get({ x: 16, y: 0, z: 0 })).toBe(BlockVerificationLevel.Skipped);
            expect(CellFlags.opaqueMask(grid.occlusionMaskAt({ x: 15, y: 0, z: 0 }))).not.toBe(0);
            expect(CellFlags.opaqueMask(grid.occlusionMaskAt({ x: 14, y: 0, z: 0 }))).toBe(0);
        }
    });

    it('a layer sweep only touches its own layer', () => {
        const structureBounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 3, z: 2 } };
        const layerBounds = { min: { x: 0, y: 1, z: 0 }, max: { x: 2, y: 2, z: 2 } };
        const knownGrid = knownGridFor(structureBounds);
        sweep({ bounds: layerBounds, knownGrid, levelAt: () => BlockVerificationLevel.NoMatch });
        expect(knownGrid.get({ x: 1, y: 1, z: 1 })).toBe(BlockVerificationLevel.NoMatch);
        expect(knownGrid.get({ x: 1, y: 0, z: 1 })).toBe(BlockVerificationLevel.Unknown);
        expect(knownGrid.get({ x: 1, y: 2, z: 1 })).toBe(BlockVerificationLevel.Unknown);
    });

    it('sweeping an unchanged world leaves the version alone', () => {
        const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 2, y: 2, z: 2 } };
        const knownGrid = knownGridFor(bounds);
        const levelAt = (location) => location.x === 0 ? BlockVerificationLevel.Match : BlockVerificationLevel.Missing;
        sweep({ bounds, knownGrid, levelAt });
        const afterFirstPass = knownGrid.version;
        sweep({ bounds, knownGrid, levelAt });
        expect(knownGrid.version).toBe(afterFirstPass);
    });

    it('cells only count as settled once the layer above them is verified', () => {
        const bounds = { min: { x: 0, y: 0, z: 0 }, max: { x: 4, y: 3, z: 2 } };
        const volume = 24;
        const running = createSweep({ bounds, knownGrid: knownGridFor(bounds), levelAt: () => BlockVerificationLevel.Missing });
        const steps = running.run();
        expect(running.settledCount(volume)).toBe(0);
        const settledCounts = [];
        for (let step = steps.next(); !step.done; step = steps.next())
            settledCounts.push(running.settledCount(volume));
        expect(settledCounts, 'one count per row of 4, a layer of 8 behind until all is verified').toEqual([0, 0, 4, 8, 12, volume]);
    });

    it('in a single layer, cells are settled once the next row is verified', () => {
        const bounds = { min: { x: 0, y: 1, z: 0 }, max: { x: 4, y: 2, z: 3 } };
        const running = createSweep({ bounds, knownGrid: knownGridFor(bounds), levelAt: () => BlockVerificationLevel.Missing });
        const steps = running.run();
        const settledCounts = [];
        for (let step = steps.next(); !step.done; step = steps.next())
            settledCounts.push(running.settledCount(12));
        expect(settledCounts).toEqual([0, 4, 12]);
    });
});
