import { system, TicksPerSecond } from "@minecraft/server";
import { BlockVerificationLevel } from "../../Enums/BlockVerificationLevel";
import { renderProfileOf } from "../../Enums/RenderMode";
import { Vector } from "../../../lib/Vector";
import { RedrawPlan } from "../RedrawPlan";
import { TickAllowance } from "../TickAllowance";
import { DebugBoxLayer } from "./DebugBoxLayer";
import { FaceSchedule } from "./FaceSchedule";
import { LoadedArea } from "./LoadedArea";
import { NOT_LOADED, PreviewParticleLayer } from "./PreviewParticleLayer";

const RENDER_INTERVAL_TICKS = 1;
// Twice the time and faces that are planned for a tick, to catch up after a slow one.
const REDRAW_MS = 10;
const MAX_REDRAWN_FACES = 380;
const SCAN_MS = 6;
const BACKGROUND_SCAN_MS = 2;
const MAX_NEW_FACES = 260;
const CELLS_PER_TIME_CHECK = 8;
const CHUNK_CHECK_INTERVAL_TICKS = 10;

// Particles can't be removed, only left to run out. Short lives make old layers and old
// positions go away quickly, but every face then has to be drawn again more often.
const MIN_LIFE_TICKS = 30;
const SEE_THROUGH_MIN_LIFE_TICKS = 80;
// Where the player may soon be too far away to draw them again, so they stay for a while.
const EDGE_MIN_LIFE_TICKS = 600;

// Every tick, this draws faces again that are about to run out, and then looks through the
// structure for blocks that aren't on screen yet. The first time, it follows right behind
// the verifier instead of waiting for it to finish.
export class BlockPreviewRenderer {
    instance;

    #profile;
    #boxes = new DebugBoxLayer();
    #loadedArea = new LoadedArea();
    #particles;
    #runner;
    #schedule;
    #scheduleBounds;
    #cursor = 0;
    #scanCredit = 0;
    #isFirstScan = true;

    constructor(instance) {
        this.instance = instance;
        this.#applyRenderMode();
    }

    refresh() {
        this.#stop();
        this.#applyRenderMode();
        if (!this.instance.isEnabled() || !this.instance.options.verifier.isEnabled)
            return;
        this.#runner = system.runInterval(() => this.#renderNextSlice(), RENDER_INTERVAL_TICKS);
    }

    renderBlockAt(location) {
        if (!this.#runner)
            return;
        const frame = this.#openFrame();
        if (!frame)
            return;
        const index = frame.grid.indexOf(location);
        // The first scan draws the blocks it hasn't come to yet by itself.
        if (index !== -1 && index < frame.readyCount)
            this.#drawCell(frame, location, index);
    }

    #applyRenderMode() {
        this.#profile = renderProfileOf(this.instance.options.renderMode);
        this.#particles = new PreviewParticleLayer(this.#profile.blockPreview);
    }

    #stop() {
        this.#boxes.clear();
        this.#schedule?.clear();
        this.#schedule = void 0;
        this.#scheduleBounds = void 0;
        if (!this.#runner)
            return;
        system.clearRun(this.#runner);
        this.#runner = void 0;
    }

    #renderNextSlice() {
        const frame = this.#openFrame();
        if (!frame)
            return;
        if (system.currentTick % CHUNK_CHECK_INTERVAL_TICKS === 0)
            this.#wakeLoadedChunks(frame);
        this.#redrawDue(frame);
        this.#drawWoken(frame);
        this.#scanForNew(frame);
    }

    #wakeLoadedChunks(frame) {
        this.#schedule.wakeLoadedChunks((index) =>
            this.#drawCell(frame, frame.grid.locationAt(index), index) !== NOT_LOADED);
    }

    #redrawDue(frame) {
        const deadline = TickAllowance.deadline(REDRAW_MS);
        const maxFaces = TickAllowance.faces(MAX_REDRAWN_FACES);
        const startedAt = Date.now();
        let faceCount = 0;
        for (const index of this.#schedule.due()) {
            faceCount += Math.max(0, this.#drawCell(frame, frame.grid.locationAt(index), index));
            if (faceCount >= maxFaces || Date.now() >= deadline)
                break;
        }
        RedrawPlan.measure(faceCount, Date.now() - startedAt);
    }

    #drawWoken(frame) {
        const deadline = TickAllowance.deadline(SCAN_MS);
        let facesLeft = TickAllowance.faces(MAX_NEW_FACES);
        for (const index of this.#schedule.woken()) {
            facesLeft -= Math.max(0, this.#drawCell(frame, frame.grid.locationAt(index), index));
            if (facesLeft <= 0 || Date.now() >= deadline)
                break;
        }
    }

    #scanForNew(frame) {
        const deadline = TickAllowance.deadline(this.#isFirstScan ? SCAN_MS : BACKGROUND_SCAN_MS);
        let facesLeft = TickAllowance.faces(MAX_NEW_FACES);
        let cellsLeft = this.#cellsToScan(frame.volume);
        for (let count = 1; cellsLeft >= 1 && this.#cursor < frame.readyCount; count++) {
            const index = this.#cursor++;
            cellsLeft--;
            if (!this.#schedule.isListed(index))
                facesLeft -= Math.max(0, this.#drawCell(frame, frame.grid.locationAt(index), index));
            if (facesLeft <= 0 || (count % CELLS_PER_TIME_CHECK === 0 && Date.now() >= deadline))
                break;
        }
        this.#scanCredit = Math.min(cellsLeft, 1);
        if (this.#cursor >= frame.volume)
            this.#endScan();
    }

    // After the first scan, blocks only change as often as the verifier looks at them.
    #cellsToScan(volume) {
        if (this.#isFirstScan)
            return volume;
        const refreshTicks = this.instance.options.verifier.refreshSeconds * TicksPerSecond;
        return this.#scanCredit + volume / Math.max(refreshTicks, 1);
    }

    #endScan() {
        this.#cursor = 0;
        this.#isFirstScan = false;
        this.#scanCredit = 0;
    }

    #openFrame() {
        const bounds = this.instance.getActiveBounds();
        const volume = Vector.volume(bounds.min, bounds.max);
        if (volume <= 0)
            return void 0;
        const drawable = this.instance.verifier.getDrawableGrid(bounds, volume);
        if (!drawable)
            return void 0;
        this.#boxes.retarget(bounds);
        this.#retargetSchedule(drawable.grid, bounds, volume);
        return {
            volume,
            grid: drawable.grid,
            readyCount: drawable.readyCount,
            dimension: this.instance.getDimension()
        };
    }

    #retargetSchedule(grid, bounds, volume) {
        if (this.#schedule && grid.matchesBounds(this.#scheduleBounds))
            return;
        this.#schedule?.clear();
        this.#schedule = new FaceSchedule(volume);
        this.#scheduleBounds = { min: { ...bounds.min }, max: { ...bounds.max } };
        this.#cursor = 0;
        this.#scanCredit = 0;
        this.#isFirstScan = true;
    }

    // Returns how many faces it drew, or NOT_LOADED.
    #drawCell(frame, location, index) {
        const verificationLevel = this.#levelToDraw(frame, location);
        const isEmpty = verificationLevel === BlockVerificationLevel.Unknown || verificationLevel === BlockVerificationLevel.Air;
        if (isEmpty && !this.#schedule.isListed(index) && !this.#boxes.has(index))
            return 0;
        const origin = this.instance.toGlobalCoords(location);
        const isSeeThrough = verificationLevel !== BlockVerificationLevel.Missing || !this.#profile.blockPreview;
        const dueTick = isEmpty ? 0 : RedrawPlan.nextTickWithRoom(this.#minLifeTicks(frame, origin, isSeeThrough));
        const faceCount = isEmpty || !this.#profile.particleOverlays ? 0 : this.#drawFaces(frame, {
            location, origin, verificationLevel, lifetimeSeconds: RedrawPlan.lifeSeconds(dueTick, isSeeThrough)
        });
        const isLoaded = faceCount !== NOT_LOADED;
        if (this.#profile.debugMarkers)
            this.#boxes.draw(index, frame.dimension, origin, isLoaded ? verificationLevel : BlockVerificationLevel.Skipped);
        if (!isLoaded) {
            this.#schedule.waitForChunk(index, LoadedArea.chunkKeyOf(origin));
            return NOT_LOADED;
        }
        this.#schedule.record(index, faceCount, dueTick);
        TickAllowance.spendFaces(faceCount);
        return faceCount;
    }

    #minLifeTicks(frame, origin, isSeeThrough) {
        if (this.#loadedArea.isNearEdge(frame.dimension, origin))
            return EDGE_MIN_LIFE_TICKS;
        return isSeeThrough ? SEE_THROUGH_MIN_LIFE_TICKS : MIN_LIFE_TICKS;
    }

    // The verifier skips chunks that aren't loaded. This checks if they are by now, instead of
    // waiting until the verifier has come by again.
    #levelToDraw(frame, location) {
        const level = frame.grid.get(location);
        if (level !== BlockVerificationLevel.Skipped || !this.#profile.particleOverlays)
            return level;
        this.instance.verifier.patchCell(location);
        return frame.grid.get(location);
    }

    #drawFaces(frame, { location, origin, verificationLevel, lifetimeSeconds }) {
        const block = this.instance.getBlock(location);
        if (verificationLevel === BlockVerificationLevel.Skipped)
            return isAir(block) ? 0 : NOT_LOADED;
        return this.#particles.draw({
            dimension: frame.dimension,
            origin,
            block,
            verificationLevel,
            lifetimeSeconds,
            occlusionMask: frame.grid.occlusionMaskAt(location)
        });
    }
}

function isAir(block) {
    return !block || block.typeId === "minecraft:air";
}
