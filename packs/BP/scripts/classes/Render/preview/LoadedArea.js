import { system } from "@minecraft/server";

const CHUNK_SIZE = 16;
const EDGE_WIDTH = 2 * CHUNK_SIZE;
const EDGE_OFFSETS = Object.freeze([[EDGE_WIDTH, 0], [-EDGE_WIDTH, 0], [0, EDGE_WIDTH], [0, -EDGE_WIDTH]]);
const REMEMBER_TICKS = 20;

// Nothing can be drawn in chunks that aren't loaded. This tells which blocks are close to them.
export class LoadedArea {
    #isEdgeByChunk = new Map();
    #forgetTick = 0;

    static chunkKeyOf(origin) {
        return `${Math.floor(origin.x / CHUNK_SIZE)},${Math.floor(origin.z / CHUNK_SIZE)}`;
    }

    isNearEdge(dimension, origin) {
        if (system.currentTick >= this.#forgetTick) {
            this.#isEdgeByChunk.clear();
            this.#forgetTick = system.currentTick + REMEMBER_TICKS;
        }
        const chunkKey = LoadedArea.chunkKeyOf(origin);
        let isEdge = this.#isEdgeByChunk.get(chunkKey);
        if (isEdge === void 0) {
            isEdge = EDGE_OFFSETS.some(([x, z]) =>
                !dimension.isChunkLoaded({ x: origin.x + x, y: origin.y, z: origin.z + z }));
            this.#isEdgeByChunk.set(chunkKey, isEdge);
        }
        return isEdge;
    }
}
