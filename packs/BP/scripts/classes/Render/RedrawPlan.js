import { system, TicksPerSecond } from "@minecraft/server";

const MS_PER_TICK = 1000 / TicksPerSecond;
const MAX_FACES_PER_TICK = 160;
const MIN_FACES_PER_TICK = 20;
// Slow devices and lagging games get less to do each time, and faces that last longer instead.
const PLANNED_MS = 5;
const PLANNED_FACES = 240;
const MEASURED_FACES = 4000;
const MEASURED_MS = 400;
const TICK_LENGTH_CHANGE = 0.05;
// Faces last this much longer than planned, plus the length of a slow tick, so there's no gap.
const SPARE_TICKS = 2;
// See-through faces look darker while the old one and the new one are both there.
const SEE_THROUGH_SPARE_TICKS = 0.5;
const MAX_SLOW_TICK = 10;
const SLOW_TICK_FADE = 0.98;

// Plans when the faces of all holograms are drawn again, never more in one tick than there's
// time for. Particles run out in real time, so these are ticks of 50 ms, even if the game lags.
export class RedrawPlan {
    static #startedAt = Date.now();
    static #syncedTick = -1;
    static #now = 0;
    static #slowTick = 1;
    static #averageTick = 1;
    static #facesByTick = new Map();
    static #firstWithRoom = new Map();
    // Starts with a guess, so the first few faces don't decide everything.
    static #measuredFaces = MEASURED_FACES / 2;
    static #measuredMs = MEASURED_FACES / 100;

    static now() {
        RedrawPlan.#sync();
        return RedrawPlan.#now;
    }

    static nextTickWithRoom(minLifeTicks) {
        const facesPerTick = RedrawPlan.facesPerTick();
        let tick = Math.max(RedrawPlan.#firstWithRoom.get(minLifeTicks) ?? 0, RedrawPlan.now() + minLifeTicks);
        while (RedrawPlan.#facesByTick.get(tick) >= facesPerTick)
            tick++;
        RedrawPlan.#firstWithRoom.set(minLifeTicks, tick);
        return tick;
    }

    static lifeSeconds(dueTick, isSeeThrough = false) {
        const spareTicks = (isSeeThrough ? SEE_THROUGH_SPARE_TICKS : SPARE_TICKS) + RedrawPlan.#slowTick;
        return (dueTick - RedrawPlan.now() + spareTicks) / TicksPerSecond;
    }

    static add(tick, faceCount) {
        RedrawPlan.#facesByTick.set(tick, (RedrawPlan.#facesByTick.get(tick) ?? 0) + faceCount);
    }

    static remove(tick, faceCount) {
        if (tick <= RedrawPlan.now())
            return;
        RedrawPlan.add(tick, -faceCount);
        for (const [minLifeTicks, firstTick] of RedrawPlan.#firstWithRoom)
            RedrawPlan.#firstWithRoom.set(minLifeTicks, Math.min(firstTick, tick));
    }

    // How many ticks of 50 ms one tick of the game takes.
    static averageTick() {
        RedrawPlan.#sync();
        return RedrawPlan.#averageTick;
    }

    static measure(faceCount, ms) {
        if (faceCount === 0)
            return;
        RedrawPlan.#measuredFaces += faceCount;
        RedrawPlan.#measuredMs += ms;
        if (RedrawPlan.#measuredFaces < MEASURED_FACES && RedrawPlan.#measuredMs < MEASURED_MS)
            return;
        RedrawPlan.#measuredFaces /= 2;
        RedrawPlan.#measuredMs /= 2;
    }

    static facesPerTick() {
        const affordable = PLANNED_MS * RedrawPlan.#measuredFaces / RedrawPlan.#measuredMs;
        const facesPerTick = Math.min(affordable, PLANNED_FACES) / RedrawPlan.#averageTick;
        return Math.min(MAX_FACES_PER_TICK, Math.max(MIN_FACES_PER_TICK, facesPerTick));
    }

    static #sync() {
        if (RedrawPlan.#syncedTick === system.currentTick)
            return;
        RedrawPlan.#syncedTick = system.currentTick;
        const before = RedrawPlan.#now;
        // If the clock of the device is set back, go on from here.
        if (Date.now() < RedrawPlan.#startedAt + before * MS_PER_TICK)
            RedrawPlan.#startedAt = Date.now() - before * MS_PER_TICK;
        RedrawPlan.#now = Math.floor((Date.now() - RedrawPlan.#startedAt) / MS_PER_TICK);
        const passed = Math.min(RedrawPlan.#now - before, MAX_SLOW_TICK);
        RedrawPlan.#averageTick += (Math.max(1, passed) - RedrawPlan.#averageTick) * TICK_LENGTH_CHANGE;
        RedrawPlan.#slowTick = Math.max(1, passed, RedrawPlan.#slowTick * SLOW_TICK_FADE);
        for (const tick of RedrawPlan.#facesByTick.keys()) {
            if (tick <= RedrawPlan.#now)
                RedrawPlan.#facesByTick.delete(tick);
        }
    }
}
