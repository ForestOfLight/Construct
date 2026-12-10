import { describe, it, expect } from 'vitest';
import { StructureMaterials } from '../../../../../packs/BP/scripts/classes/Materials/StructureMaterials.js';

function fakeContainer(stacks) {
    return {
        size: stacks.length,
        isValid: true,
        getSlot: (index) => ({
            hasItem: () => stacks[index] !== void 0,
            typeId: stacks[index]?.typeId,
            amount: stacks[index]?.amount,
            getItem: () => fakeItemStack(stacks[index])
        })
    };
}

function fakeItemStack(stack) {
    if (!stack)
        return void 0;
    return {
        typeId: stack.typeId,
        amount: stack.amount,
        getComponent: (componentId) => {
            if (componentId === 'minecraft:inventory' && stack.contents)
                return { container: fakeContainer(stack.contents) };
            return void 0;
        }
    };
}

function materials() {
    return {
        'minecraft:stone': { count: 100, stackSize: 64 },
        'minecraft:oak_log': { count: 10, stackSize: 64 }
    };
}

const inventory = [
    { typeId: 'minecraft:stone', amount: 20 },
    {
        typeId: 'minecraft:shulker_box',
        amount: 1,
        contents: [
            { typeId: 'minecraft:stone', amount: 64 },
            void 0,
            { typeId: 'minecraft:oak_log', amount: 10 }
        ]
    }
];

describe('StructureMaterials.subtractInventory', () => {
    it('ignores item inventory contents by default', () => {
        const remaining = StructureMaterials.subtractInventory(materials(), fakeContainer(inventory));
        expect(remaining).toEqual({
            'minecraft:stone': { count: 80, stackSize: 64 },
            'minecraft:oak_log': { count: 10, stackSize: 64 }
        });
    });

    it('subtracts shulker box contents when includeItemInventories is set', () => {
        const input = materials();
        const remaining = StructureMaterials.subtractInventory(input, fakeContainer(inventory), { includeItemInventories: true });
        expect(remaining).toEqual({ 'minecraft:stone': { count: 16, stackSize: 64 } });
        expect(input['minecraft:stone'].count, 'input is not mutated').toBe(100);
    });

    it('skips item inventories whose container cannot be read', () => {
        const container = fakeContainer([{ typeId: 'minecraft:shulker_box', amount: 1 }]);
        container.getSlot = () => ({
            hasItem: () => true,
            typeId: 'minecraft:shulker_box',
            amount: 1,
            getItem: () => ({ getComponent: () => { throw new Error('invalid container'); } })
        });
        const remaining = StructureMaterials.subtractInventory(materials(), container, { includeItemInventories: true });
        expect(remaining).toEqual(materials());
    });
});
