import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { system } from '@minecraft/server';
import { FaceSchedule } from '../../../../../../packs/BP/scripts/classes/Render/preview/FaceSchedule.js';
import { RedrawPlan } from '../../../../../../packs/BP/scripts/classes/Render/RedrawPlan.js';

const MS_PER_TICK = 50;
// Keeps going from one test to the next, like a real clock.
let clock = Date.now();

function pass(ticks) {
    clock += ticks * MS_PER_TICK;
    vi.setSystemTime(clock);
    system.currentTick++;
}

function dueNow(schedule) {
    return Array.from(schedule.due());
}

describe('FaceSchedule', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'], now: clock });
        system.currentTick = (system.currentTick ?? 0) + 1;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('a block comes back when its faces are about to run out', () => {
        const schedule = new FaceSchedule(10);
        schedule.record(3, 6, RedrawPlan.now() + 40);
        pass(39);
        expect(dueNow(schedule)).toEqual([]);
        pass(1);
        expect(dueNow(schedule)).toEqual([3]);
    });

    it('blocks come back in time when the game lags', () => {
        const schedule = new FaceSchedule(10);
        schedule.record(3, 6, RedrawPlan.now() + 40);
        for (let laggingTick = 0; laggingTick < 10; laggingTick++)
            pass(4);
        expect(dueNow(schedule)).toEqual([3]);
    });

    it('blocks there was no time for come first next tick', () => {
        const schedule = new FaceSchedule(10);
        for (const index of [1, 2, 3])
            schedule.record(index, 1, RedrawPlan.now() + 40);
        pass(40);
        const dueBlocks = schedule.due();
        expect(dueBlocks.next().value).toBe(1);
        dueBlocks.return();
        pass(1);
        expect(dueNow(schedule)).toEqual([2, 3]);
    });

    it('a block without faces is not listed and never comes back', () => {
        const schedule = new FaceSchedule(10);
        schedule.record(4, 6, RedrawPlan.now() + 40);
        expect(schedule.isListed(4)).toBe(true);
        schedule.record(4, 0, RedrawPlan.now() + 41);
        expect(schedule.isListed(4)).toBe(false);
        pass(100);
        expect(dueNow(schedule)).toEqual([]);
    });

    it('a block that was drawn again early only comes back once', () => {
        const schedule = new FaceSchedule(10);
        schedule.record(5, 6, RedrawPlan.now() + 40);
        schedule.record(5, 6, RedrawPlan.now() + 50);
        pass(40);
        expect(dueNow(schedule)).toEqual([]);
        pass(10);
        expect(dueNow(schedule)).toEqual([5]);
    });

    it('blocks in a chunk that is not loaded come back once it is', () => {
        const schedule = new FaceSchedule(10);
        for (const index of [1, 2, 3])
            schedule.waitForChunk(index, '0,0');
        const tried = [];
        schedule.wakeLoadedChunks((index) => {
            tried.push(index);
            return false;
        });
        expect(tried).toEqual([1]);
        expect(dueNow(schedule)).toEqual([]);
        schedule.record(2, 6, RedrawPlan.now() + 40);
        schedule.wakeLoadedChunks((index) => {
            schedule.record(index, 6, RedrawPlan.now() + 40);
            return true;
        });
        expect(dueNow(schedule), 'blocks on screen never have to wait for these').toEqual([]);
        expect(Array.from(schedule.woken()), 'only 3 is still waiting').toEqual([3]);
        schedule.wakeLoadedChunks(() => expect.unreachable('nothing is waiting anymore'));
    });

    it('clearing gives the planned time back', () => {
        const schedule = new FaceSchedule(1000);
        const firstTick = RedrawPlan.nextTickWithRoom(30);
        for (let index = 0; index < 1000; index++)
            schedule.record(index, 6, RedrawPlan.nextTickWithRoom(30));
        expect(RedrawPlan.nextTickWithRoom(30)).toBeGreaterThan(firstTick);
        schedule.clear();
        expect(RedrawPlan.nextTickWithRoom(30)).toBe(firstTick);
        expect(schedule.isListed(0)).toBe(false);
    });
});
