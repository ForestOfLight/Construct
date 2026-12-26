// Armed means the drawn picture does not yet describe the current bounds, so the
// next pass should run flat out. The verifier clears it once a pass is finished.
export class PriorityPass {
    #isArmed = false;

    arm() {
        this.#isArmed = true;
    }

    isArmed() {
        return this.#isArmed;
    }

    disarm() {
        this.#isArmed = false;
    }
}
