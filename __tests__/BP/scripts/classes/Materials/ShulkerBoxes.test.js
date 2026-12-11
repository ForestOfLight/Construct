import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Container, ItemStack } from '@minecraft/server';
import { ShulkerBoxes } from '../../../../../packs/BP/scripts/classes/Materials/ShulkerBoxes.js';

function stack(typeId, amount) {
    return new ItemStack(typeId, amount);
}

function shulker(items, typeId = 'minecraft:shulker_box') {
    const container = new Container({ size: 27, items });
    const itemStack = stack(typeId, 1);
    const withInventory = (target) => {
        target.getComponent.mockImplementation((componentId) => (componentId === 'minecraft:inventory' ? { container } : void 0));
        target.clone.mockImplementation(() => withInventory(stack(typeId, 1)));
        return target;
    };
    return { itemStack: withInventory(itemStack), container };
}

describe('ShulkerBoxes.isShulkerBox', () => {
    it('matches plain and dyed shulker boxes only', () => {
        expect(ShulkerBoxes.isShulkerBox('minecraft:shulker_box')).toBe(true);
        expect(ShulkerBoxes.isShulkerBox('minecraft:undyed_shulker_box')).toBe(true);
        expect(ShulkerBoxes.isShulkerBox('minecraft:light_blue_shulker_box')).toBe(true);
        expect(ShulkerBoxes.isShulkerBox('minecraft:bundle')).toBe(false);
        expect(ShulkerBoxes.isShulkerBox('minecraft:shulker_shell')).toBe(false);
        expect(ShulkerBoxes.isShulkerBox(void 0)).toBe(false);
    });
});

describe('ShulkerBoxes.getContainer', () => {
    it('returns undefined when reading the inventory throws', () => {
        const itemStack = stack('minecraft:shulker_box', 1);
        itemStack.getComponent.mockImplementation(() => { throw new Error('invalid container'); });
        expect(ShulkerBoxes.getContainer(itemStack)).toBeUndefined();
    });

    it('ignores non-shulker items that have an inventory', () => {
        const bundle = stack('minecraft:bundle', 1);
        bundle.getComponent.mockImplementation(() => ({ container: new Container() }));
        expect(ShulkerBoxes.getContainer(bundle)).toBeUndefined();
    });
});

describe('ShulkerBoxes searching', () => {
    let inventory;

    beforeEach(() => {
        const a = shulker({ 0: stack('minecraft:stone', 10), 3: stack('minecraft:dirt', 5) });
        const b = shulker({ 1: stack('minecraft:stone', 40) }, 'minecraft:red_shulker_box');
        inventory = new Container({ size: 36, items: { 2: a.itemStack, 4: stack('minecraft:stone', 64), 9: b.itemStack } });
    });

    it('counts only items inside shulker boxes', () => {
        expect(ShulkerBoxes.countItems(inventory, 'minecraft:stone')).toBe(50);
        expect(ShulkerBoxes.countItems(inventory, 'minecraft:dirt')).toBe(5);
        expect(ShulkerBoxes.countItems(inventory, 'minecraft:oak_log')).toBe(0);
    });

    it('reports whether any shulker box holds an item', () => {
        expect(ShulkerBoxes.hasItem(inventory, 'minecraft:dirt')).toBe(true);
        expect(ShulkerBoxes.hasItem(inventory, 'minecraft:oak_log')).toBe(false);
    });

    it('finds the smallest and largest stacks', () => {
        expect(ShulkerBoxes.findSmallestStack(inventory, 'minecraft:stone')).toMatchObject({ index: 0, amount: 10 });
        expect(ShulkerBoxes.findLargestStack(inventory, 'minecraft:stone')).toMatchObject({ index: 1, amount: 40 });
        expect(ShulkerBoxes.findSmallestStack(inventory, 'minecraft:oak_log')).toBeUndefined();
    });
});

describe('ShulkerBoxes.takeItems', () => {
    it('removes part of a stack and writes the shulker back to its slot', () => {
        const box = shulker({ 0: stack('minecraft:stone', 10) });
        const inventory = new Container({ size: 36, items: { 5: box.itemStack } });
        const match = ShulkerBoxes.findSmallestStack(inventory, 'minecraft:stone');
        const setItemSpy = vi.spyOn(match.shulkerSlot, 'setItem');

        const taken = ShulkerBoxes.takeItems(match, 3);

        expect(taken).toMatchObject({ typeId: 'minecraft:stone', amount: 3 });
        expect(box.container.getItem(0).amount).toBe(7);
        expect(setItemSpy).toHaveBeenCalledWith(match.shulkerItemStack);
    });

    it('empties the shulker slot when taking the whole stack', () => {
        const box = shulker({ 4: stack('minecraft:stone', 10) });
        const inventory = new Container({ size: 36, items: { 0: box.itemStack } });
        const match = ShulkerBoxes.findLargestStack(inventory, 'minecraft:stone');

        const taken = ShulkerBoxes.takeItems(match);

        expect(taken).toMatchObject({ typeId: 'minecraft:stone', amount: 10 });
        expect(box.container.getItem(4)).toBeUndefined();
    });
});
