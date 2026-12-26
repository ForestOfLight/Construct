import { RedrawPlan } from "../RedrawPlan";

// Instead of a number of faces, for blocks in chunks that aren't loaded.
const WAITING = 0xFFFF;

// Remembers which blocks of one hologram are on screen and when each one has to be drawn again.
export class FaceSchedule {
    #dueTicks;
    #faceCounts;
    #indexesByTick = new Map();
    #late = [];
    #waitingByChunk = new Map();
    #woken = [];
    #collectedTick = RedrawPlan.now();

    constructor(volume) {
        this.#dueTicks = new Int32Array(volume);
        this.#faceCounts = new Uint16Array(volume);
    }

    // Listed blocks come back by themselves, so there's no need to look for them.
    isListed(index) {
        return this.#faceCounts[index] > 0;
    }

    isWaiting(index) {
        return this.#faceCounts[index] === WAITING;
    }

    record(index, faceCount, dueTick) {
        this.#forget(index);
        if (faceCount === 0)
            return;
        this.#faceCounts[index] = faceCount;
        this.#dueTicks[index] = dueTick;
        RedrawPlan.add(dueTick, faceCount);
        const indexes = this.#indexesByTick.get(dueTick);
        if (indexes)
            indexes.push(index);
        else
            this.#indexesByTick.set(dueTick, [index]);
    }

    waitForChunk(index, chunkKey) {
        this.#forget(index);
        this.#faceCounts[index] = WAITING;
        const waiting = this.#waitingByChunk.get(chunkKey);
        if (waiting)
            waiting.add(index);
        else
            this.#waitingByChunk.set(chunkKey, new Set([index]));
    }

    // Tries one block of each chunk. If that works, woken() gives the rest of the chunk.
    wakeLoadedChunks(tryToDraw) {
        for (const [chunkKey, waiting] of this.#waitingByChunk) {
            const index = this.#firstWaiting(waiting);
            if (index !== void 0 && !tryToDraw(index))
                continue;
            this.#waitingByChunk.delete(chunkKey);
            for (const wokenIndex of waiting)
                this.#woken.push(wokenIndex);
        }
    }

    // Gives the blocks that are about to run out. The ones there's no time for come first next tick.
    *due() {
        const now = RedrawPlan.now();
        this.#collectDue(now);
        const late = this.#late;
        let next = 0;
        try {
            while (next < late.length) {
                const index = late[next++];
                if (this.#isShown(index) && this.#dueTicks[index] <= now)
                    yield index;
            }
        } finally {
            this.#late = late.slice(next);
        }
    }

    // Gives the blocks whose chunk was loaded. They aren't on screen, so the ones that are go first.
    *woken() {
        while (this.#woken.length > 0) {
            const index = this.#woken.pop();
            if (this.isWaiting(index))
                yield index;
        }
    }

    // Gives the planned time back to the other holograms.
    clear() {
        for (const indexes of this.#indexesByTick.values()) {
            for (const index of indexes)
                this.#forget(index);
        }
        this.#indexesByTick.clear();
        this.#waitingByChunk.clear();
        this.#late = [];
        this.#woken = [];
    }

    #isShown(index) {
        return this.isListed(index) && !this.isWaiting(index);
    }

    #firstWaiting(indexes) {
        for (const index of indexes) {
            if (this.isWaiting(index))
                return index;
            indexes.delete(index);
        }
        return void 0;
    }

    #forget(index) {
        if (this.#isShown(index))
            RedrawPlan.remove(this.#dueTicks[index], this.#faceCounts[index]);
        this.#faceCounts[index] = 0;
    }

    #collectDue(now) {
        while (this.#collectedTick < now) {
            const tick = ++this.#collectedTick;
            for (const index of this.#indexesByTick.get(tick) ?? [])
                this.#late.push(index);
            this.#indexesByTick.delete(tick);
        }
    }
}
