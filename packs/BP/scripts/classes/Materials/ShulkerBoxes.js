import { ItemComponentTypes } from "@minecraft/server";

const SHULKER_BOX_PATTERN = /^minecraft:(\w+_)?shulker_box$/;

export class ShulkerBoxes {
    static isShulkerBox(typeId) {
        return SHULKER_BOX_PATTERN.test(typeId ?? '');
    }

    static getContainer(itemStack) {
        if (!ShulkerBoxes.isShulkerBox(itemStack?.typeId))
            return void 0;
        try {
            const container = itemStack.getComponent(ItemComponentTypes.Inventory)?.container;
            return container?.isValid ? container : void 0;
        } catch {
            return void 0;
        }
    }

    // Yields every stack of typeId inside the shulker boxes in inventoryContainer.
    static *findItems(inventoryContainer, typeId) {
        for (let shulkerSlotIndex = 0; shulkerSlotIndex < inventoryContainer.size; shulkerSlotIndex++) {
            const shulkerSlot = inventoryContainer.getSlot(shulkerSlotIndex);
            if (!shulkerSlot.hasItem() || !ShulkerBoxes.isShulkerBox(shulkerSlot.typeId))
                continue;
            const shulkerItemStack = shulkerSlot.getItem();
            const shulkerContainer = ShulkerBoxes.getContainer(shulkerItemStack);
            if (!shulkerContainer)
                continue;
            for (let index = 0; index < shulkerContainer.size; index++) {
                const itemStack = shulkerContainer.getItem(index);
                if (itemStack?.typeId === typeId)
                    yield { shulkerSlot, shulkerItemStack, shulkerContainer, index, amount: itemStack.amount };
            }
        }
    }

    static hasItem(inventoryContainer, typeId) {
        return !ShulkerBoxes.findItems(inventoryContainer, typeId).next().done;
    }

    static countItems(inventoryContainer, typeId) {
        let count = 0;
        for (const match of ShulkerBoxes.findItems(inventoryContainer, typeId))
            count += match.amount;
        return count;
    }

    static findSmallestStack(inventoryContainer, typeId) {
        let smallest;
        for (const match of ShulkerBoxes.findItems(inventoryContainer, typeId)) {
            if (!smallest || match.amount < smallest.amount)
                smallest = match;
        }
        return smallest;
    }

    static findLargestStack(inventoryContainer, typeId) {
        let largest;
        for (const match of ShulkerBoxes.findItems(inventoryContainer, typeId)) {
            if (!largest || match.amount > largest.amount)
                largest = match;
        }
        return largest;
    }

    // Removes up to amount items from a match returned by findItems. Returns the removed ItemStack.
    static takeItems(match, amount = match.amount) {
        const { shulkerSlot, shulkerItemStack, shulkerContainer, index } = match;
        const itemStack = shulkerContainer.getItem(index);
        if (!itemStack)
            return void 0;
        const takeAmount = Math.min(amount, itemStack.amount);
        const taken = itemStack.clone();
        taken.amount = takeAmount;
        if (takeAmount === itemStack.amount) {
            shulkerContainer.setItem(index, void 0);
        } else {
            itemStack.amount -= takeAmount;
            shulkerContainer.setItem(index, itemStack);
        }
        shulkerSlot.setItem(shulkerItemStack);
        return taken;
    }
}
