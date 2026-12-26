import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TicksPerSecond } from '@minecraft/server';

const MS_PER_TICK = 50;
const FACES_PER_BLOCK = 6;
const MIN_LIFE_TICKS = 30;

describe('RedrawPlan', () => {
    let RedrawPlan;
    let system;

    function pass(ticks) {
        vi.setSystemTime(Date.now() + ticks * MS_PER_TICK);
        system.currentTick++;
        return RedrawPlan.now();
    }

    beforeEach(async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.resetModules();
        ({ system } = await import('@minecraft/server'));
        system.currentTick = 1;
        ({ RedrawPlan } = await import('../../../../../packs/BP/scripts/classes/Render/RedrawPlan.js'));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('never plans more faces in one tick than there is time for', () => {
        const planned = new Map();
        for (let block = 0; block < 5000; block++) {
            const tick = RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS);
            RedrawPlan.add(tick, FACES_PER_BLOCK);
            planned.set(tick, (planned.get(tick) ?? 0) + FACES_PER_BLOCK);
        }
        expect(Math.max(...planned.values())).toBeLessThan(RedrawPlan.facesPerTick() + FACES_PER_BLOCK);
    });

    it('faces last longer than it takes until they are drawn again', () => {
        const dueTick = RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS);
        expect(RedrawPlan.lifeSeconds(dueTick) * TicksPerSecond).toBeGreaterThan(dueTick - RedrawPlan.now());
    });

    it('goes by real time when the game lags', () => {
        const before = RedrawPlan.now();
        expect(pass(3)).toBe(before + 3);
    });

    it('a lagging game gets less to do and faces that last longer', () => {
        const facesPerTick = RedrawPlan.facesPerTick();
        const spareSeconds = RedrawPlan.lifeSeconds(RedrawPlan.now());
        for (let laggingTick = 0; laggingTick < 100; laggingTick++)
            pass(4);
        expect(RedrawPlan.facesPerTick()).toBeLessThan(facesPerTick);
        expect(RedrawPlan.lifeSeconds(RedrawPlan.now())).toBeGreaterThan(spareSeconds);
    });

    it('a slow device gets less to do', () => {
        const facesPerTick = RedrawPlan.facesPerTick();
        for (let tick = 0; tick < 100; tick++)
            RedrawPlan.measure(100, 10);
        expect(RedrawPlan.facesPerTick()).toBeLessThan(facesPerTick);
        expect(RedrawPlan.facesPerTick()).toBeGreaterThan(0);
    });

    it('time in which nothing was drawn says nothing about the device', () => {
        const facesPerTick = RedrawPlan.facesPerTick();
        for (let tick = 0; tick < 1000; tick++)
            RedrawPlan.measure(0, 1);
        expect(RedrawPlan.facesPerTick()).toBe(facesPerTick);
    });

    it('goes on when the clock of the device is set back', () => {
        const before = pass(10);
        expect(pass(-1000)).toBe(before);
        expect(pass(3)).toBe(before + 3);
    });

    it('see-through faces overlap for a shorter time', () => {
        const dueTick = RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS);
        expect(RedrawPlan.lifeSeconds(dueTick, true)).toBeLessThan(RedrawPlan.lifeSeconds(dueTick));
        expect(RedrawPlan.lifeSeconds(dueTick, true) * TicksPerSecond).toBeGreaterThan(dueTick - RedrawPlan.now());
    });

    it('room that is given back is used again', () => {
        const first = RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS);
        RedrawPlan.add(first, 1000);
        expect(RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS)).toBe(first + 1);
        RedrawPlan.remove(first, 1000);
        expect(RedrawPlan.nextTickWithRoom(MIN_LIFE_TICKS)).toBe(first);
    });
});
