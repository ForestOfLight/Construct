import { system } from "@minecraft/server";
import { RedrawPlan } from "./RedrawPlan";

// All holograms share this, so having several on doesn't slow the game down.
const MAX_MS_PER_TICK = 14;
const MAX_FACES_PER_TICK = 420;

// Every hologram may always do this much, so none of them ever stops completely.
const MIN_MS = 1;
const MIN_FACES = 20;

// Particles run out in real time, so a lagging game, with fewer ticks, needs more done in each of them.
const MAX_LAG_FACTOR_FACES = 4;
const MAX_LAG_FACTOR_MS = 2;

export class TickAllowance {
    static #tick = -1;
    static #startedAt = 0;
    static #facesLeft = 0;

    // When the work has to stop, in the same milliseconds as Date.now().
    static deadline(wantedMs) {
        TickAllowance.#sync();
        const now = Date.now();
        const lag = Math.min(RedrawPlan.averageTick(), MAX_LAG_FACTOR_MS);
        return Math.max(now + MIN_MS, Math.min(now + wantedMs * lag, TickAllowance.#startedAt + MAX_MS_PER_TICK * lag));
    }

    static faces(wantedFaces) {
        TickAllowance.#sync();
        return Math.max(MIN_FACES, Math.min(wantedFaces * TickAllowance.#faceLag(), TickAllowance.#facesLeft));
    }

    static spendFaces(count) {
        TickAllowance.#sync();
        TickAllowance.#facesLeft -= count;
    }

    static #sync() {
        if (TickAllowance.#tick === system.currentTick)
            return;
        TickAllowance.#tick = system.currentTick;
        TickAllowance.#startedAt = Date.now();
        TickAllowance.#facesLeft = MAX_FACES_PER_TICK * TickAllowance.#faceLag();
    }

    static #faceLag() {
        return Math.min(RedrawPlan.averageTick(), MAX_LAG_FACTOR_FACES);
    }
}
