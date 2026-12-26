import { system } from "@minecraft/server";
import { Vector } from "../../lib/Vector";
import { BlockVerificationLevel } from "../Enums/BlockVerificationLevel";
import { CellVerifier } from "./CellVerifier";
import { GridBuffers } from "./GridBuffers";
import { PriorityPass } from "./PriorityPass";
import { RefreshRate } from "./RefreshRate";
import { DebugBoxSweepObserver } from "./DebugBoxSweepObserver";
import { SilentSweepObserver } from "./SilentSweepObserver";
import { VerificationRun } from "./VerificationRun";
import { VerificationSweep } from "./VerificationSweep";
import { InstanceVerifierSettings } from "./InstanceVerifierSettings";
import { StandaloneVerifierSettings } from "./StandaloneVerifierSettings";

// The first pass after a change is short and has to be fast. The ones after it never stop, so they stay small.
const PRIORITY_MS_PER_TICK = 7;
const BACKGROUND_MS_PER_TICK = 2;

export class StructureVerifier {
    #instance;
    #settings;
    #buffers = new GridBuffers();
    #priorityPass = new PriorityPass();
    #run;
    #loop;
    #isPassPending = false;

    static forInstance(instance) {
        return new StructureVerifier(instance, new InstanceVerifierSettings(instance));
    }

    static standalone(instance, options) {
        return new StructureVerifier(instance, new StandaloneVerifierSettings(options));
    }

    constructor(instance, settings) {
        this.#instance = instance;
        this.#settings = settings;
    }

    isEnabled() {
        return this.#settings.isEnabled();
    }

    getCompletedGrid() {
        return this.#buffers.completed();
    }

    // Gives the finished grid, or else the one being filled in. Only the first `readyCount` cells can be drawn.
    getDrawableGrid(bounds, volume) {
        const completed = this.#buffers.completed();
        if (completed?.matchesBounds(bounds))
            return { grid: completed, readyCount: volume };
        const filling = this.#buffers.filling();
        if (!this.#run || !filling?.matchesBounds(bounds))
            return void 0;
        return { grid: filling, readyCount: this.#run.settledCount(volume) };
    }

    getKnownState() {
        if (!this.isEnabled())
            return void 0;
        this.#syncKnownState();
        return this.#buffers.known();
    }

    refresh(isPriority = false) {
        this.#stopLoop();
        this.#cancelRun();
        if (isPriority) {
            this.#priorityPass.arm();
            this.#buffers.dropCompleted();
        }
        if (this.#instance.isEnabled())
            this.#startLoop();
    }

    async verifyStructure(shouldRender = false) {
        if (!this.isEnabled())
            return void 0;
        const bounds = this.#instance.getActiveBounds();
        const volume = Vector.volume(bounds.min, bounds.max);
        if (volume <= 0)
            return this.#buffers.completed();
        this.#cancelRun();
        const run = this.#beginRun(bounds, volume, shouldRender);
        this.#finishRun(run, await run.start());
        return this.#buffers.completed();
    }

    patchCell(location) {
        const completed = this.#buffers.completed();
        const known = this.#buffers.known();
        if (!completed && !known)
            return;
        const cell = this.#tryVerifyCell(location);
        if (!cell || cell.verificationLevel === BlockVerificationLevel.Skipped)
            return;
        completed?.setCell(location, cell.verificationLevel, cell.flags);
        this.#buffers.filling()?.setCell(location, cell.verificationLevel, cell.flags);
        known?.setLevel(location, cell.verificationLevel);
    }

    #tryVerifyCell(location) {
        try {
            return this.#newCellVerifier().verify(location);
        } catch {
            return void 0;
        }
    }

    #startLoop() {
        this.#isPassPending = true;
        this.#loop = system.runInterval(() => {
            if (this.#isPassPending)
                this.verifyStructure();
        });
    }

    #stopLoop() {
        if (!this.#loop)
            return;
        system.clearRun(this.#loop);
        this.#loop = void 0;
    }

    #beginRun(bounds, volume, shouldRender) {
        this.#isPassPending = false;
        this.#syncKnownState();
        this.#run = new VerificationRun(
            this.#newSweep(bounds, shouldRender),
            this.#blocksPerTick(volume),
            this.#priorityPass.isArmed() ? PRIORITY_MS_PER_TICK : BACKGROUND_MS_PER_TICK
        );
        return this.#run;
    }

    #syncKnownState() {
        const { dimensionId, location } = this.#instance.getLocation();
        this.#buffers.syncKnown(
            { dimensionId, worldLocation: location, structureId: this.#instance.getStructureId() },
            this.#instance.getBounds()
        );
    }

    #blocksPerTick(volume) {
        if (this.#priorityPass.isArmed())
            return RefreshRate.priorityBlocksPerTick();
        return this.#settings.blocksPerTick(volume);
    }

    #finishRun(run, didComplete) {
        if (this.#run === run)
            this.#run = void 0;
        if (!didComplete)
            return;
        this.#priorityPass.disarm();
        this.#buffers.commit();
        this.#isPassPending = true;
    }

    #cancelRun() {
        this.#run?.cancel();
    }

    #newSweep(bounds, shouldRender) {
        return new VerificationSweep({
            bounds,
            grid: this.#buffers.beginPass(bounds),
            knownGrid: this.#buffers.known(),
            origin: this.#instance.toGlobalCoords({ x: 0, y: 0, z: 0 }),
            cellVerifier: this.#newCellVerifier(),
            observer: this.#newObserver(shouldRender)
        });
    }

    #newCellVerifier() {
        return new CellVerifier(this.#instance, this.#settings.showsBlockPreview());
    }

    #newObserver(shouldRender) {
        if (!shouldRender)
            return new SilentSweepObserver();
        return new DebugBoxSweepObserver(this.#instance, this.#settings.particleLifetimeSeconds());
    }
}
