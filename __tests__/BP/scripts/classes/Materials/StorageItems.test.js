import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Container, ItemStack } from '@minecraft/server';
import { StorageItems } from '../../../../../packs/BP/scripts/classes/Materials/StorageItems.js';

function stack(typeId, amount) {
    return new ItemStack(typeId, amount);
}

function storageItem(items, typeId = 'minecraft:shulker_box') {
    const container = new Container({ size: 27, items });
    const itemStack = stack(typeId, 1);
    const withInventory = (target) => {
        target.getComponent.mockImplementation((componentId) => (componentId === 'minecraft:inventory' ? { container } : void 0));
        target.clone.mockImplementation(() => withInventory(stack(typeId, 1)));
        return target;
    };
    return { itemStack: withInventory(itemStack), container };
}

describe('StorageItems.getContainer', () => {
    it('returns the container of any item with an inventory', () => {
        const shulkerBox = storageItem({}, 'minecraft:light_blue_shulker_box');
        const bundle = storageItem({}, 'minecraft:bundle');
        const customItem = storageItem({}, 'example:backpack');
        expect(StorageItems.getContainer(shulkerBox.itemStack)).toBe(shulkerBox.container);
        expect(StorageItems.getContainer(bundle.itemStack)).toBe(bundle.container);
        expect(StorageItems.getContainer(customItem.itemStack)).toBe(customItem.container);
    });

    it('returns undefined for items without an inventory', () => {
        expect(StorageItems.getContainer(stack('minecraft:stone', 1))).toBeUndefined();
        expect(StorageItems.getContainer(void 0)).toBeUndefined();
    });

    it('returns undefined when the container is invalid', () => {
        const itemStack = stack('minecraft:bundle', 1);
        itemStack.getComponent.mockImplementation(() => ({ container: { isValid: false } }));
        expect(StorageItems.getContainer(itemStack)).toBeUndefined();
    });

    it('returns undefined when reading the inventory throws', () => {
        const itemStack = stack('minecraft:shulker_box', 1);
        itemStack.getComponent.mockImplementation(() => { throw new Error('invalid container'); });
        expect(StorageItems.getContainer(itemStack)).toBeUndefined();
    });
});

describe('StorageItems searching', () => {
    let inventory;

    beforeEach(() => {
        const a = storageItem({ 0: stack('minecraft:stone', 10), 3: stack('minecraft:dirt', 5) });
        const b = storageItem({ 1: stack('minecraft:stone', 40) }, 'minecraft:bundle');
        inventory = new Container({ size: 36, items: { 2: a.itemStack, 4: stack('minecraft:stone', 64), 9: b.itemStack } });
    });

    it('finds every storage item container with its slot', () => {
        const found = [...StorageItems.findStorageContainers(inventory)];
        expect(found).toHaveLength(2);
        expect(found.map(({ storageItemStack }) => storageItemStack.typeId)).toEqual(['minecraft:shulker_box', 'minecraft:bundle']);
        expect(found[0].storageContainer.getItem(3).typeId).toBe('minecraft:dirt');
        expect(found[1].storageSlot.getItem().typeId).toBe('minecraft:bundle');
    });

    it('counts only items inside storage items', () => {
        expect(StorageItems.countItems(inventory, 'minecraft:stone')).toBe(50);
        expect(StorageItems.countItems(inventory, 'minecraft:dirt')).toBe(5);
        expect(StorageItems.countItems(inventory, 'minecraft:oak_log')).toBe(0);
    });

    it('reports whether any storage item holds an item', () => {
        expect(StorageItems.hasItem(inventory, 'minecraft:dirt')).toBe(true);
        expect(StorageItems.hasItem(inventory, 'minecraft:oak_log')).toBe(false);
    });

    it('finds the smallest and largest stacks', () => {
        expect(StorageItems.findSmallestStack(inventory, 'minecraft:stone')).toMatchObject({ index: 0, amount: 10 });
        expect(StorageItems.findLargestStack(inventory, 'minecraft:stone')).toMatchObject({ index: 1, amount: 40 });
        expect(StorageItems.findSmallestStack(inventory, 'minecraft:oak_log')).toBeUndefined();
    });
});

describe('StorageItems.takeItems', () => {
    it('removes part of a stack and writes the storage item back to its slot', () => {
        const box = storageItem({ 0: stack('minecraft:stone', 10) });
        const inventory = new Container({ size: 36, items: { 5: box.itemStack } });
        const match = StorageItems.findSmallestStack(inventory, 'minecraft:stone');
        const setItemSpy = vi.spyOn(match.storageSlot, 'setItem');

        const taken = StorageItems.takeItems(match, 3);

        expect(taken).toMatchObject({ typeId: 'minecraft:stone', amount: 3 });
        expect(box.container.getItem(0).amount).toBe(7);
        expect(setItemSpy).toHaveBeenCalledWith(match.storageItemStack);
    });

    it('empties the storage item slot when taking the whole stack', () => {
        const box = storageItem({ 4: stack('minecraft:stone', 10) });
        const inventory = new Container({ size: 36, items: { 0: box.itemStack } });
        const match = StorageItems.findLargestStack(inventory, 'minecraft:stone');

        const taken = StorageItems.takeItems(match);

        expect(taken).toMatchObject({ typeId: 'minecraft:stone', amount: 10 });
        expect(box.container.getItem(4)).toBeUndefined();
    });
});
