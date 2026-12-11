import { EntityComponentTypes, EquipmentSlot, GameMode } from "@minecraft/server";
import { fetchMatchingItemSlotIndex } from "../../utils";
import { Raycaster } from "../Raycaster";
import { StructureBlockConverter } from "./StructureBlockConverter";
import { StorageItems } from "../Materials/StorageItems";
import { pullItemsFromStorageItems } from "../../options/pullItemsFromStorageItems";

export class StructurePickBlock {
    static #HOTBAR_ITEM_SLOTS = 9;

    static perform(player) {
        const placeableItemStack = StructurePickBlock.#getItemStackFromTargetedStructure(player);
        if (!placeableItemStack)
            return;
        const itemSlotIndexToUse = fetchMatchingItemSlotIndex(player, placeableItemStack?.typeId);
        const equippableComponent = player.getComponent(EntityComponentTypes.Equippable);
        const mainHandSlot = equippableComponent?.getEquipmentSlot(EquipmentSlot.Mainhand);
        if (itemSlotIndexToUse !== void 0)
            StructurePickBlock.#swapItemIntoHotbar(player, itemSlotIndexToUse, mainHandSlot);
        else if (!StructurePickBlock.#tryPickBlockFromStorageItem(player, mainHandSlot, placeableItemStack.typeId)
            && player.getGameMode() === GameMode.Creative)
            StructurePickBlock.#pickBlockCreative(player, mainHandSlot, placeableItemStack);
    }

    static #tryPickBlockFromStorageItem(player, mainHandSlot, typeId) {
        if (!pullItemsFromStorageItems.isEnabled(player.id))
            return false;
        const inventoryContainer = player.getComponent(EntityComponentTypes.Inventory)?.container;
        if (!inventoryContainer)
            return false;
        const match = StorageItems.findLargestStack(inventoryContainer, typeId);
        if (!match)
            return false;
        const firstEmptySlotNum = inventoryContainer.firstEmptySlot();
        if (firstEmptySlotNum === void 0) {
            player.onScreenDisplay.setActionBar({ translate: 'construct.pickblock.inventoryfull' });
            return true;
        }
        const itemStack = StorageItems.takeItems(match);
        if (!itemStack)
            return false;
        inventoryContainer.setItem(firstEmptySlotNum, itemStack);
        StructurePickBlock.#swapItemIntoHotbar(player, firstEmptySlotNum, mainHandSlot);
        return true;
    }

    static #getItemStackFromTargetedStructure(player) {
        const hit = Raycaster.getTargetedStructureBlock(player, { isFirst: true, collideWithWorldBlocks: true, useActiveLayer: true });
        if (!hit?.block)
            return void 0;
        return StructureBlockConverter.sanitizeToPlaceableItemStacks(hit?.block)[0];
    }

    static #swapItemIntoHotbar(player, sourceSlotIndex, hotbarReplacementSlot) {
        const inventoryContainer = player.getComponent(EntityComponentTypes.Inventory)?.container;
        if (sourceSlotIndex < StructurePickBlock.#HOTBAR_ITEM_SLOTS) {
            player.selectedSlotIndex = sourceSlotIndex;
            return;
        }
        const emptyHotbarSlotIndex = StructurePickBlock.#getFirstEmptyHotbarSlotIndex(inventoryContainer);
        const sourceSlot = inventoryContainer.getSlot(sourceSlotIndex);
        if (emptyHotbarSlotIndex === void 0) {
            StructurePickBlock.#swapSlots(sourceSlot, hotbarReplacementSlot)
        } else {
            const itemToMove = sourceSlot.getItem();
            sourceSlot.setItem(void 0);
            const emptyHotbarSlot = inventoryContainer.getSlot(emptyHotbarSlotIndex);
            emptyHotbarSlot.setItem(itemToMove);
            player.selectedSlotIndex = emptyHotbarSlotIndex;
        }
    }

    static #pickBlockCreative(player, mainHandSlot, placeableItemStack) {
        const inventoryContainer = player.getComponent(EntityComponentTypes.Inventory)?.container;
        const firstEmptySlotNum = inventoryContainer.firstEmptySlot();
        if (firstEmptySlotNum === void 0) {
            player.onScreenDisplay.setActionBar({ translate: 'construct.pickblock.inventoryfull' });
            return;
        }
        const emptySlot = inventoryContainer?.getSlot(firstEmptySlotNum);
        emptySlot.setItem(placeableItemStack);
        StructurePickBlock.#swapItemIntoHotbar(player, firstEmptySlotNum, mainHandSlot);
    }

    static #getFirstEmptyHotbarSlotIndex(inventoryContainer) {
        for (let index = 0; index < StructurePickBlock.#HOTBAR_ITEM_SLOTS; index++) {
            if (!inventoryContainer.getItem(index))
                return index;
        }
        return void 0;
    }

    static #swapSlots(slotOne, slotTwo) {
        const slotOneItem = slotOne.getItem();
        const slotTwoItem = slotTwo.getItem();
        slotOne.setItem(slotTwoItem);
        slotTwo.setItem(slotOneItem);
    }
}