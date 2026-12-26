import { BlockVerificationLevel } from "../Enums/BlockVerificationLevel.js";
import { Vector } from "../../lib/Vector.js";
import { ChunkGrid } from "./ChunkGrid.js";
import { SkippedChunkTracker } from "./SkippedChunkTracker.js";

export class VerificationSweep {
    #bounds;
    #grid;
    #knownGrid;
    #cellVerifier;
    #observer;
    #chunks;
    #skippedChunks = new SkippedChunkTracker();
    #location = new Vector();
    #verifiedCount = 0;

    constructor({ bounds, grid, cellVerifier, observer, origin, knownGrid }) {
        this.#bounds = bounds;
        this.#grid = grid;
        this.#knownGrid = knownGrid;
        this.#cellVerifier = cellVerifier;
        this.#observer = observer;
        this.#chunks = new ChunkGrid(origin);
    }

    // How many cells, counted from the start, are done together with all their neighbors.
    // Only then is it known which of their faces are hidden.
    settledCount(volume) {
        if (this.#verifiedCount >= volume)
            return volume;
        const width = this.#bounds.max.x - this.#bounds.min.x;
        const height = this.#bounds.max.y - this.#bounds.min.y;
        const neighborDistance = height > 1 ? volume / height : width;
        return Math.max(0, this.#verifiedCount - neighborDistance);
    }

    *run() {
        for (let y = this.#bounds.min.y; y < this.#bounds.max.y; y++) {
            this.#skippedChunks.startLayer();
            for (let z = this.#bounds.min.z; z < this.#bounds.max.z; z++)
                yield* this.#sweepRow(y, z);
        }
    }

    *#sweepRow(y, z) {
        for (let x = this.#bounds.min.x; x < this.#bounds.max.x;) {
            const endX = this.#sweepChunkSpan(x, y, z);
            this.#verifiedCount += endX - x;
            yield endX - x;
            x = endX;
        }
    }

    #sweepChunkSpan(startX, y, z) {
        const chunkKey = this.#chunks.keyAt(startX, z);
        const endX = Math.min(this.#chunks.endOfSpanX(startX), this.#bounds.max.x);
        if (this.#skippedChunks.isSkipped(chunkKey))
            this.#markSkipped(startX, endX, y, z);
        else
            this.#verifySpan(chunkKey, startX, endX, y, z);
        return endX;
    }

    #verifySpan(chunkKey, startX, endX, y, z) {
        let x = startX;
        try {
            for (; x < endX; x++)
                this.#verifyCell(this.#location.set(x, y, z));
        } catch (error) {
            if (!this.#skippedChunks.trackError(error, chunkKey))
                throw error;
            this.#markSkipped(x, endX, y, z);
        }
    }

    #verifyCell(location) {
        const { verificationLevel, flags } = this.#cellVerifier.verify(location);
        if (verificationLevel === BlockVerificationLevel.Skipped) {
            this.#skipCell(location);
            return;
        }
        this.#grid.setCell(location, verificationLevel, flags);
        this.#knownGrid.setLevel(location, verificationLevel);
        this.#observer.onCellVerified(location, verificationLevel);
    }

    #markSkipped(startX, endX, y, z) {
        for (let x = startX; x < endX; x++)
            this.#skipCell(this.#location.set(x, y, z));
    }

    #skipCell(location) {
        const flags = this.#cellVerifier.flagsWhenSkipped(location, this.#knownGrid.get(location));
        this.#grid.setCell(location, BlockVerificationLevel.Skipped, flags);
    }
}
