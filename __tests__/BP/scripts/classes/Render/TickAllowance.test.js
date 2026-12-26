import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { system } from '@minecraft/server';
import { TickAllowance } from '../../../../../packs/BP/scripts/classes/Render/TickAllowance.js';

const MANY_FACES = 100000;
const LONG_MS = 1000;
const START = 5000;

describe('TickAllowance', () => {
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'], now: START });
        system.currentTick = (system.currentTick ?? 0) + 1;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('all holograms share the faces of one tick', () => {
        const available = TickAllowance.faces(MANY_FACES);
        TickAllowance.spendFaces(available - 50);
        expect(TickAllowance.faces(MANY_FACES)).toBe(50);
        system.currentTick++;
        expect(TickAllowance.faces(MANY_FACES)).toBe(available);
    });

    it('a hologram may always draw something', () => {
        TickAllowance.spendFaces(MANY_FACES);
        expect(TickAllowance.faces(MANY_FACES)).toBeGreaterThan(0);
    });

    it('all holograms share the time of one tick, but each always gets some', () => {
        const end = TickAllowance.deadline(LONG_MS);
        expect(end).toBeLessThan(START + LONG_MS);
        vi.setSystemTime(START + 5);
        expect(TickAllowance.deadline(LONG_MS)).toBe(end);
        vi.setSystemTime(START + LONG_MS);
        expect(TickAllowance.deadline(LONG_MS)).toBeGreaterThan(Date.now());
    });
});
