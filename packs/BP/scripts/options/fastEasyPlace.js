import { BuilderOption } from '../classes/Builder/BuilderOption';
import { EntityComponentTypes, EquipmentSlot, GameMode, ItemStack, system, world } from '@minecraft/server';
import { bannedBlocks, whitelistedBlockStates, bannedDimensionBlocks } from './easyPlaceConversions';
import { placeBlock, hasItems } from '../utils';
import { Raycaster } from '../classes/Raycaster';
import { Builders } from '../classes/Builder/Builders';
import { PlayerRunners } from '../classes/Builder/PlayerRunners';
import { Vector } from '../lib/Vector';
import { StructureBlockConverter } from '../classes/Structure/StructureBlockConverter';
import { disableFastEasyPlace } from './admin/disableFastEasyPlace';
import { pullItemsFromStorageItems } from './pullItemsFromStorageItems';

const locationsPlacedLastTick = new Set();
const ACTION_ITEM = 'construct:easy_place';
const placingRunners = new PlayerRunners(system);

const builderOption = new BuilderOption({
    identifier: 'fastEasyPlace',
    order: 2,
    displayName: { translate: 'construct.option.fasteasyplace.name' },
    description: { translate: 'construct.option.fasteasyplace.description' },
    howToUse: { translate: 'construct.option.fasteasyplace.howto' },
    lock: {
        isLocked: () => disableFastEasyPlace.isEnabled(),
        reason: { translate: 'construct.option.lockedbyadmin' }
    },
    onEnableCallback: (playerId) => giveActionItem(playerId),
    onDisableCallback: (playerId) => {
        placingRunners.stop(playerId);
        removeActionItem(playerId);
    }
});

function giveActionItem(playerId) {
    const player = world.getEntity(playerId);
    const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
    const itemStack = new ItemStack(ACTION_ITEM);
    const offhandItemStack = player.getComponent(EntityComponentTypes.Equippable).getEquipment(EquipmentSlot.Offhand);
    if (!container.contains(itemStack) && offhandItemStack?.typeId !== ACTION_ITEM) {
        const remainingItemStack = container.addItem(itemStack);
        if (remainingItemStack)
            player.dimension.spawnItem(remainingItemStack, player.location);
    }
}

function removeActionItem(playerId) {
    const builder = Builders.get(playerId);
    if (builder.isOptionEnabled('easyPlace'))
        return;
    const player = world.getEntity(playerId);
    const container = player.getComponent(EntityComponentTypes.Inventory)?.container;
    for (let i = 0; i < container.size; i++) {
        const itemStack = container.getItem(i);
        if (itemStack?.typeId === ACTION_ITEM)
            container.setItem(i, void 0);
    }
    const equipment = player.getComponent(EntityComponentTypes.Equippable);
    const offhandItemStack = equipment?.getEquipment(EquipmentSlot.Offhand);
    if (offhandItemStack?.typeId === ACTION_ITEM) 
        equipment.setEquipment(EquipmentSlot.Offhand, void 0);
    
}

system.runInterval(onPlacingTick);
world.beforeEvents.playerInteractWithBlock.subscribe(onPlayerInteractWithBlock);
world.afterEvents.itemStartUse.subscribe(onItemStartUse);
world.afterEvents.itemStopUse.subscribe(onItemStopUse);
world.beforeEvents.playerLeave.subscribe((event) => {
    if (event.player)
        placingRunners.stop(event.player.id);
});

function onItemStartUse(event) {
    if (event.itemStack?.typeId !== ACTION_ITEM)
        return;
    placingRunners.start(event.source.id, () => onPlacingTick(event.source));
}

function onItemStopUse(event) {
    placingRunners.stop(event.source.id);
}

function onPlacingTick(player) {
    if (player && builderOption.isEnabled(player.id))
        processEasyPlace(player);
}

function onPlayerInteractWithBlock(event) {
    const { player, block, isFirstEvent } = event;
    if (!player || !isFirstEvent || !block || !builderOption.isEnabled(player.id) || !isHoldingActionItem(player)) return;
    preventAction(event, player);
    processEasyPlace(player);
}

function processEasyPlace(player) {
    if (!player || !isHoldingActionItem(player)) return;
    const hit = Raycaster.getTargetedStructureBlock(player, { isFirst: true });
    if (!hit)
        return;
    const worldBlock = player.dimension.getBlock(hit.location);
    if (!worldBlock)
        return;
    if (locationsPlacedLastTick.has(JSON.stringify(worldBlock.location)))
        return;
    locationsPlacedLastTick.add(JSON.stringify(worldBlock.location));
    system.runTimeout(() => {
        locationsPlacedLastTick.delete(JSON.stringify(worldBlock.location));
    }, 2);
    tryPlaceBlock(player, worldBlock, hit.block);
}

function preventAction(event, player) {
    event.cancel = true;
    system.run(() => {
        player.onScreenDisplay.setActionBar({ translate: 'construct.option.easyplace.actionprevented' });
    });
}

function isHoldingActionItem(player) {
    try {
        const mainhandItemStack = player.getComponent(EntityComponentTypes.Equippable).getEquipment(EquipmentSlot.Mainhand);
        if (!mainhandItemStack)
            return false;
        return mainhandItemStack.typeId === ACTION_ITEM;
    } catch {
        return false;
    }
}

function tryPlaceBlock(player, worldBlock, structureBlock) {
    if (isBannedBlock(player, structureBlock) || !locationIsPlaceable(player, worldBlock))
        return;
    const gameMode = player.getGameMode();
    let permutation = StructureBlockConverter.fromBannedBlockToValidPermutation(structureBlock);
    if (gameMode === GameMode.Survival)
        permutation = StructureBlockConverter.toDefaultState(permutation);
    if (!isSupported(worldBlock, permutation))
        return;
    if (gameMode === GameMode.Creative) 
        placeBlock(player, worldBlock, permutation);
     else if (gameMode === GameMode.Survival) 
        tryPlaceBlockSurvival(player, worldBlock, permutation);
    
}

function locationIsPlaceable(player, worldBlock) {
    return (worldBlock.isAir || worldBlock.isLiquid) && !isBlockInsidePlayer(player, worldBlock);
}

export function isBannedBlock(player, structureBlock) {
    if (!structureBlock)
        return true;
    const blockId = structureBlock.typeId.replace('minecraft:', '');
    if (bannedBlocks.some((pattern) => pattern.test(blockId)))
        return true;
    if (bannedDimensionBlocks[player.dimension.id.replace('minecraft:', '')]?.includes(blockId))
        return true;
    const allowedStates = whitelistedBlockStates[blockId];
    if (allowedStates) {
        for (const [stateKey, stateValue] of Object.entries(allowedStates)) {
            if (structureBlock.states[stateKey] !== stateValue)
                return true;
        }
    }
    return false;
}

function isSupported(worldBlock, permutationToPlace) {
    return worldBlock.canPlace(permutationToPlace);
}

function tryPlaceBlockSurvival(player, block, permutation) {
    const itemIdsToConsume = StructureBlockConverter.toPlaceableItemStacks(permutation).map((itemStack) => itemStack.typeId);
    const consumeOptions = { includeStorageItems: pullItemsFromStorageItems.isEnabled(player.id) };
    if (hasItems(player, itemIdsToConsume, consumeOptions))
        placeBlock(player, block, permutation, itemIdsToConsume, consumeOptions);
}

function isBlockInsidePlayer(player, worldBlock) {
    const playerAABB = player.getAABB();
    const playerCenter = Vector.from(playerAABB.center);
    const playerMin = playerCenter.subtract({ x: playerAABB.extent.x, y: playerAABB.extent.y - 0.001, z: playerAABB.extent.z });
    const playerMax = playerCenter.add(playerAABB.extent);
    const blockMin = Vector.from(worldBlock.location);
    const blockMax = blockMin.add({ x: 1, y: 1, z: 1 });
    return Vector.intersect(playerMax, playerMin, blockMax, blockMin);
}