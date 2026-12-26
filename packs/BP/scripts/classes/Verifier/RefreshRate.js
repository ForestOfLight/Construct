import { TicksPerSecond } from "@minecraft/server";

export class RefreshRate {
    // The first pass after a change goes as fast as the time in each tick allows (see VerificationRun).
    static PRIORITY_BLOCKS_PER_TICK = Infinity;

    static MIN_SECONDS = 1;
    static MAX_SECONDS = 60;
    static SECONDS_STEP = 1;
    static DEFAULT_SECONDS = 15;

    static clampSeconds(seconds) {
        return Math.min(RefreshRate.MAX_SECONDS, Math.max(RefreshRate.MIN_SECONDS, seconds));
    }

    static priorityBlocksPerTick() {
        return RefreshRate.PRIORITY_BLOCKS_PER_TICK;
    }

    static blocksPerTick(volume, refreshSeconds) {
        if (volume <= 0)
            return 0;
        const seconds = Math.max(refreshSeconds, RefreshRate.MIN_SECONDS);
        return volume / (seconds * TicksPerSecond);
    }
}
