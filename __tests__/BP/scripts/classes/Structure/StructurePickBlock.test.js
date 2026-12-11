import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Container, GameMode, ItemStack, world } from '@minecraft/server';

vi.mock('../../../../../packs/BP/scripts/classes/Raycaster', () => ({
    Raycaster: { getTargetedStructureBlock: vi.fn() }
}));
vi.mock('../../../../../packs/BP/scripts/classes/Structure/StructureBlockConverter', () => ({
    StructureBlockConverter: { sanitizeToPlaceableItemStacks: vi.fn() }
}));

const { Raycaster } = await import('../../../../../packs/BP/scripts/classes/Raycaster');
const { StructureBlockConverter } = await import('../../../../../packs/BP/scripts/classes/Structure/StructureBlockConverter');
const { StructurePickBlock } = await import('../../../../../packs/BP/scripts/classes/Structure/StructurePickBlock.js');
const { pullItemsFromStorageItems } = await import('../../../../../packs/BP/scripts/options/pullItemsFromStorageItems.js');
const { disablePullItemsFromStorageItems } = await import('../../../../../packs/BP/scripts/options/admin/disablePullItemsFromStorageItems.js');

const PLAYER_ID = 'player1';

function stack(typeId, amount) {
    return new ItemStack(typeId, amount);
}

function storageItem(items, typeId = 'minecraft:shulker_box') {
    const container = new Container({ size: 27, items });
    const withInventory = (target) => {
        target.getComponent.mockImplementation((componentId) => (componentId === 'minecraft:inventory' ? { container } : void 0));
        target.clone.mockImplementation(() => withInventory(stack(typeId, 1)));
        return target;
    };
    return { itemStack: withInventory(stack(typeId, 1)), container };
}

function fakePlayer(inventory, gameMode = GameMode.Survival) {
    let mainHand;
    return {
        id: PLAYER_ID,
        selectedSlotIndex: 0,
        getGameMode: () => gameMode,
        onScreenDisplay: { setActionBar: vi.fn() },
        getComponent: (componentId) => {
            if (componentId === 'minecraft:inventory')
                return { container: inventory };
            if (componentId === 'minecraft:equippable')
                return { getEquipmentSlot: () => ({ getItem: () => mainHand, setItem: (item) => { mainHand = item; } }) };
            return void 0;
        }
    };
}

function enableOption(value = true) {
    world.setDynamicProperty(pullItemsFromStorageItems.dynamicPropertyKey(PLAYER_ID), value);
}

describe('StructurePickBlock with pullItemsFromStorageItems', () => {
    let box;
    let inventory;

    beforeEach(() => {
        Raycaster.getTargetedStructureBlock.mockReturnValue({ block: {} });
        StructureBlockConverter.sanitizeToPlaceableItemStacks.mockReturnValue([stack('minecraft:stone', 1)]);
        box = storageItem({ 0: stack('minecraft:stone', 10), 1: stack('minecraft:stone', 30) });
        inventory = new Container({ size: 36, items: { 0: stack('minecraft:dirt', 1), 20: box.itemStack } });
    });

    it('pulls the largest stack out of a storage item into the hotbar', () => {
        enableOption();
        const player = fakePlayer(inventory);

        StructurePickBlock.perform(player);

        expect(inventory.getItem(1)).toMatchObject({ typeId: 'minecraft:stone', amount: 30 });
        expect(player.selectedSlotIndex).toBe(1);
        expect(box.container.getItem(1)).toBeUndefined();
        expect(box.container.getItem(0).amount).toBe(10);
    });

    it('does nothing with storage items when the option is off', () => {
        const player = fakePlayer(inventory);

        StructurePickBlock.perform(player);

        expect(inventory.getItem(1)).toBeUndefined();
        expect(box.container.getItem(1).amount).toBe(30);
    });

    it('does nothing with storage items when an admin disabled the option', () => {
        enableOption();
        world.setDynamicProperty(disablePullItemsFromStorageItems.dynamicPropertyKey(), true);
        const player = fakePlayer(inventory);

        StructurePickBlock.perform(player);

        expect(inventory.getItem(1)).toBeUndefined();
        expect(box.container.getItem(1).amount).toBe(30);
    });

    it('leaves the storage item alone when the inventory is full', () => {
        enableOption();
        for (let i = 0; i < inventory.size; i++) {
            if (!inventory.getItem(i))
                inventory.setItem(i, stack('minecraft:dirt', 1));
        }
        const player = fakePlayer(inventory);

        StructurePickBlock.perform(player);

        expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledWith({ translate: 'construct.pickblock.inventoryfull' });
        expect(box.container.getItem(1).amount).toBe(30);
    });

    it('prefers items already in the inventory, including slot 0', () => {
        enableOption();
        inventory.setItem(0, stack('minecraft:stone', 5));
        const player = fakePlayer(inventory);
        player.selectedSlotIndex = 4;

        StructurePickBlock.perform(player);

        expect(player.selectedSlotIndex).toBe(0);
        expect(box.container.getItem(1).amount).toBe(30);
    });
});
