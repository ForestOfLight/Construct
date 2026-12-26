import { system } from "@minecraft/server";
import { TickAllowance } from "../Render/TickAllowance";
import { BlockBudget } from "./BlockBudget";

export class VerificationRun {
    #sweep;
    #blocksPerTick;
    #msPerTick;
    #budget = new BlockBudget();
    #steps;
    #runner;
    #settle;
    #completion;

    constructor(sweep, blocksPerTick, msPerTick) {
        this.#sweep = sweep;
        this.#blocksPerTick = blocksPerTick;
        this.#msPerTick = msPerTick;
        this.#completion = new Promise((resolve) => { this.#settle = resolve; });
    }

    start() {
        this.#steps = this.#sweep.run();
        this.#runner = system.runInterval(() => this.#advance());
        return this.#completion;
    }

    settledCount(volume) {
        return this.#sweep.settledCount(volume);
    }

    cancel() {
        this.#settleWith(false);
    }

    #advance() {
        // Blocks there was no time for aren't saved up, or a slow tick would make the next ones slow too.
        if (!this.#budget.isExhausted())
            this.#budget.clear();
        this.#budget.credit(this.#blocksPerTick);
        const deadline = TickAllowance.deadline(this.#msPerTick);
        try {
            while (!this.#budget.isExhausted()) {
                if (!this.#advanceOneStep() || Date.now() >= deadline)
                    return;
            }
        } catch (error) {
            this.#settleWith(false);
            throw error;
        }
    }

    #advanceOneStep() {
        const step = this.#steps.next();
        if (step.done) {
            this.#settleWith(true);
            return false;
        }
        this.#budget.spend(step.value);
        return true;
    }

    #settleWith(didComplete) {
        if (!this.#settle)
            return;
        const settle = this.#settle;
        this.#settle = void 0;
        this.#stop();
        settle(didComplete);
    }

    #stop() {
        if (this.#runner !== void 0)
            system.clearRun(this.#runner);
        this.#runner = void 0;
        this.#steps = void 0;
    }
}
