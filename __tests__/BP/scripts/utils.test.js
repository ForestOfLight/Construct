import { describe, it, expect, beforeEach } from 'vitest';
import { Container, ItemStack } from '@minecraft/server';
import { scheduler } from '@forestoflight/minecraft-vitest-mocks';
import { hasItems, placeBlock } from '../../../packs/BP/scripts/utils.js';

function stack(typeId, amount) {
    return new ItemStack(typeId, amount);
}

function shulker(items) {
    const container = new Container({ size: 27, items });
    const withInventory = (target) => {
        target.getComponent.mockImplementation((componentId) => (componentId === 'minecraft:inventory' ? { container } : void 0));
        target.clone.mockImplementation(() => withInventory(stack('minecraft:shulker_box', 1)));
        return target;
    };
    return { itemStack: withInventory(stack('minecraft:shulker_box', 1)), container };
}

function fakePlayer(inventory) {
    return {
        getComponent: (componentId) => (componentId === 'minecraft:inventory' ? { container: inventory } : void 0),
        dimension: { playSound: () => {}, spawnItem: () => {} },
        location: { x: 0, y: 0, z: 0 }
    };
}

function fakeBlock() {
    return {
        isLiquid: false,
        dimension: { id: 'minecraft:overworld' },
        location: { x: 0, y: 0, z: 0 },
        setPermutation: () => {}
    };
}

const stonePermutation = { type: { id: 'minecraft:stone' } };

describe('hasItems', () => {
    let box;
    let player;

    beforeEach(() => {
        box = shulker({ 0: stack('minecraft:stone', 2) });
        player = fakePlayer(new Container({ size: 36, items: { 0: box.itemStack, 1: stack('minecraft:dirt', 1) } }));
    });

    it('ignores shulker contents by default', () => {
        expect(hasItems(player, ['minecraft:stone'])).toBe(false);
    });

    it('counts shulker contents when includeShulkers is set', () => {
        expect(hasItems(player, ['minecraft:stone', 'minecraft:stone'], { includeShulkers: true })).toBe(true);
        expect(hasItems(player, ['minecraft:stone', 'minecraft:stone', 'minecraft:stone'], { includeShulkers: true })).toBe(false);
    });

    it('combines inventory and shulker contents', () => {
        expect(hasItems(player, ['minecraft:dirt', 'minecraft:stone'], { includeShulkers: true })).toBe(true);
    });
});

describe('placeBlock', () => {
    it('consumes from the inventory before shulker boxes', () => {
        const box = shulker({ 0: stack('minecraft:stone', 5) });
        const inventory = new Container({ size: 36, items: { 0: box.itemStack, 1: stack('minecraft:stone', 3) } });

        placeBlock(fakePlayer(inventory), fakeBlock(), stonePermutation, ['minecraft:stone'], { includeShulkers: true });
        scheduler.advanceTicks(1);

        expect(inventory.getItem(1).amount).toBe(2);
        expect(box.container.getItem(0).amount).toBe(5);
    });

    it('consumes from a shulker box when the inventory has none', () => {
        const box = shulker({ 0: stack('minecraft:stone', 5), 1: stack('minecraft:stone', 1) });
        const inventory = new Container({ size: 36, items: { 0: box.itemStack } });

        placeBlock(fakePlayer(inventory), fakeBlock(), stonePermutation, ['minecraft:stone'], { includeShulkers: true });
        scheduler.advanceTicks(1);

        expect(box.container.getItem(0).amount).toBe(5);
        expect(box.container.getItem(1)).toBeUndefined();
    });

    it('leaves shulker boxes alone when includeShulkers is not set', () => {
        const box = shulker({ 0: stack('minecraft:stone', 5) });
        const inventory = new Container({ size: 36, items: { 0: box.itemStack } });

        placeBlock(fakePlayer(inventory), fakeBlock(), stonePermutation, ['minecraft:stone']);
        scheduler.advanceTicks(1);

        expect(box.container.getItem(0).amount).toBe(5);
    });
});
