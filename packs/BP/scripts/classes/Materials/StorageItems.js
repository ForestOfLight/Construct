import { ItemComponentTypes } from "@minecraft/server";

export class StorageItems {
    static getContainer(itemStack) {
        try {
            const container = itemStack?.getComponent(ItemComponentTypes.Inventory)?.container;
            return container?.isValid ? container : void 0;
        } catch {
            return void 0;
        }
    }

    static *findStorageContainers(inventoryContainer) {
        for (let storageSlotIndex = 0; storageSlotIndex < inventoryContainer.size; storageSlotIndex++) {
            const storageSlot = inventoryContainer.getSlot(storageSlotIndex);
            if (!storageSlot.hasItem())
                continue;
            const storageItemStack = storageSlot.getItem();
            const storageContainer = StorageItems.getContainer(storageItemStack);
            if (storageContainer)
                yield { storageSlot, storageItemStack, storageContainer };
        }
    }

    static *findItems(inventoryContainer, typeId) {
        for (const { storageSlot, storageItemStack, storageContainer } of StorageItems.findStorageContainers(inventoryContainer)) {
            for (let index = 0; index < storageContainer.size; index++) {
                const itemStack = storageContainer.getItem(index);
                if (itemStack?.typeId === typeId)
                    yield { storageSlot, storageItemStack, storageContainer, index, amount: itemStack.amount };
            }
        }
    }

    static hasItem(inventoryContainer, typeId) {
        return !StorageItems.findItems(inventoryContainer, typeId).next().done;
    }

    static countItems(inventoryContainer, typeId) {
        let count = 0;
        for (const match of StorageItems.findItems(inventoryContainer, typeId))
            count += match.amount;
        return count;
    }

    static findSmallestStack(inventoryContainer, typeId) {
        let smallest;
        for (const match of StorageItems.findItems(inventoryContainer, typeId)) {
            if (!smallest || match.amount < smallest.amount)
                smallest = match;
        }
        return smallest;
    }

    static findLargestStack(inventoryContainer, typeId) {
        let largest;
        for (const match of StorageItems.findItems(inventoryContainer, typeId)) {
            if (!largest || match.amount > largest.amount)
                largest = match;
        }
        return largest;
    }

    static takeItems(match, amount = match.amount) {
        const { storageSlot, storageItemStack, storageContainer, index } = match;
        const itemStack = storageContainer.getItem(index);
        if (!itemStack)
            return void 0;
        const takeAmount = Math.min(amount, itemStack.amount);
        const taken = itemStack.clone();
        taken.amount = takeAmount;
        if (takeAmount === itemStack.amount) {
            storageContainer.setItem(index, void 0);
        } else {
            itemStack.amount -= takeAmount;
            storageContainer.setItem(index, itemStack);
        }
        storageSlot.setItem(storageItemStack);
        return taken;
    }
}
