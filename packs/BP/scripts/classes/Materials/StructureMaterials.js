import { ItemStack, system } from "@minecraft/server";
import { Vector } from "../../lib/Vector";
import { InstanceNotPlacedError } from "../Errors/InstanceNotPlacedError";
import { StructureBlockConverter } from "../Structure/StructureBlockConverter";
import { StorageItems } from "./StorageItems";

// Structures reuse one object for all blocks of the same kind, so each kind is only looked up once.
const itemsByBlock = new WeakMap();

function itemsOf(block) {
    let items = itemsByBlock.get(block);
    if (items === void 0) {
        items = StructureBlockConverter.toPlaceableItemStacks(block.permutation)
            .map(({ typeId, maxAmount }) => ({ typeId, maxAmount }));
        itemsByBlock.set(block, items);
    }
    return items;
}

class StructureMaterials {
    instance;
    #materials;
    #populateJobId;

    constructor(instance) {
        this.instance = instance;
        this.#materials = {};
        this.#populateJobId = void 0;
    }

    refresh() {
        this.cancelPopulate();
        this.clear();
        this.populateInstance();
    }

    cancelPopulate() {
        if (this.#populateJobId === void 0)
            return;
        system.clearJob(this.#populateJobId);
        this.#populateJobId = void 0;
    }

    populateInstance() {
        try {
            if (this.instance.hasLocation() && this.instance.isEnabled())
                this.#populateJobId = system.runJob(this.populateActive());
            else
                this.#populateJobId = system.runJob(this.populateAll());
        } catch (error) {
            if (error instanceof InstanceNotPlacedError)
                this.clear();
            else
                throw error;
        }
    }

    get materials() {
        return this.#materials;
    }

    isEmpty() {
        return Object.keys(this.#materials).length === 0;
    }

    *populateAll() {
        for (let layer = 0; layer < this.instance.getMaxLayer(); layer++) {
            for (const block of this.instance.getLayerBlocks(layer)) {
                this.countBlock(block)
                yield void 0;
            }
        }
        this.#populateJobId = void 0;
    }

    *populateActive() {
        const bounds = this.instance.getActiveBounds();
        for (let y = bounds.min.y; y < bounds.max.y; y++) {
            for (let z = bounds.min.z; z < bounds.max.z; z++) {
                for (let x = bounds.min.x; x < bounds.max.x; x++) {
                    const location = new Vector(x, y, z);
                    const block = this.instance.getBlock(location);
                    if (!block) continue;
                    this.countBlock(block);
                    yield void 0;
                }
            }
        }
        this.#populateJobId = void 0;
    }

    countBlock(block) {
        if (!block) return;
        for (const itemStack of itemsOf(block)) {
            const typeId = itemStack.typeId;
            if (!this.#materials[typeId])
                this.#materials[typeId] = { count: 0, stackSize: itemStack.maxAmount };
            this.#materials[typeId].count++;
        }
    }

    clear() {
        for (const key in this.#materials)
            delete this.#materials[key];
    }

    formatString(otherMaterials = void 0) {
        const message = { rawtext: [] };
        for (const line of this.formatLines(otherMaterials))
            message.rawtext.push(line, { text: '\n' });
        return message;
    }

    formatLines(otherMaterials = void 0) {
        const materials = otherMaterials || this.#materials;
        const sortedTypes = Object.keys(materials).sort(
            (a, b) => materials[b].count - materials[a].count
        );
        return sortedTypes.map(blockType => {
            let count = materials[blockType].count;
            let countStr = '';
            const stackSize = materials[blockType].stackSize;
            const shulkerSize = 27 * stackSize;
            if (count >= shulkerSize) {
                countStr += this.#formatShulkerCountString(count, shulkerSize);
                count %= shulkerSize;
            }
            if (count >= stackSize && stackSize > 1) {
                countStr += this.#formatStackCountString(count, stackSize);
                count %= stackSize;
            }
            if (count > 0)
                countStr += count;
            return { rawtext: [
                { text: '§3' },
                { translate: new ItemStack(blockType).localizationKey },
                { text: `§f: ${countStr}` }
            ]};
        });
    }

    #formatShulkerCountString(count, shulkerSize) {
        const numShulkers = Math.floor(count / shulkerSize);
        let formattedShulkerCount = numShulkers + `\uE200`;
        if (count > shulkerSize && count % shulkerSize > 0)
            formattedShulkerCount += ' + ';
        return formattedShulkerCount;
    }

    #formatStackCountString(count, stackSize) {
        const numStacks = Math.floor(count / stackSize);
        let formattedStackCount = '';
        formattedStackCount += `${numStacks} stack`;
        if (numStacks > 1)
            formattedStackCount += 's';
        if (count > stackSize && count % stackSize > 0)
            formattedStackCount += ' + ';
        return formattedStackCount;
    }

    static subtractInventory(materials, container, { includeStorageItems = false } = {}) {
        const remaining = {};
        for (const [typeId, entry] of Object.entries(materials))
            remaining[typeId] = { count: entry.count, stackSize: entry.stackSize };
        StructureMaterials.#subtractContainer(remaining, container, includeStorageItems);
        return remaining;
    }

    static #subtractContainer(remaining, container, includeStorageItems) {
        for (let slotIndex = 0; slotIndex < container.size; slotIndex++) {
            const slot = container.getSlot(slotIndex);
            if (slot.hasItem())
                StructureMaterials.#subtractAmount(remaining, slot.typeId, slot.amount);
        }
        if (!includeStorageItems)
            return;
        for (const { storageContainer } of StorageItems.findStorageContainers(container))
            StructureMaterials.#subtractContainer(remaining, storageContainer, false);
    }

    static #subtractAmount(remaining, typeId, amount) {
        const entry = remaining[typeId];
        if (!entry)
            return;
        entry.count -= amount;
        if (entry.count <= 0)
            delete remaining[typeId];
    }
}

export { StructureMaterials };