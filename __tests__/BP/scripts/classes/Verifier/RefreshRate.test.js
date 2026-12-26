import { describe, it, expect } from 'vitest';
import { RefreshRate } from '../../../../../packs/BP/scripts/classes/Verifier/RefreshRate.js';
import { TicksPerSecond } from '@minecraft/server';

const CLOSE_DIGITS = 9;

function secondsPerPass(volume, refreshSeconds) {
    return volume / (RefreshRate.blocksPerTick(volume, refreshSeconds) * TicksPerSecond);
}

describe('RefreshRate', () => {
    it('the default refresh is 15 seconds', () => {
        expect(RefreshRate.DEFAULT_SECONDS).toBe(15);
    });

    it('structures of any size are spread over the requested seconds', () => {
        expect(RefreshRate.blocksPerTick(343, 15)).toBeCloseTo(343 / 300, CLOSE_DIGITS);
        for (const volume of [343, 1000, 262144])
            expect(secondsPerPass(volume, 15)).toBeCloseTo(15, CLOSE_DIGITS);
    });

    it('a slow setting produces a sub-one-block-per-tick rate', () => {
        expect(RefreshRate.blocksPerTick(343, 60), 'the whole point of the fractional budget').toBeLessThan(1);
        expect(secondsPerPass(343, 60)).toBeCloseTo(60, CLOSE_DIGITS);
    });

    it('a priority pass is only limited by time', () => {
        expect(RefreshRate.priorityBlocksPerTick()).toBe(Infinity);
    });

    it('an empty structure does not divide by zero', () => {
        expect(RefreshRate.blocksPerTick(0, 15)).toBe(0);
    });

    it('the slider range is clamped in both directions', () => {
        expect(RefreshRate.clampSeconds(0)).toBe(RefreshRate.MIN_SECONDS);
        expect(RefreshRate.clampSeconds(1000)).toBe(RefreshRate.MAX_SECONDS);
        expect(RefreshRate.clampSeconds(15)).toBe(15);
    });
});
