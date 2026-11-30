// Ember Isle — the castaway: movement, gathering, eating, sleeping, and the slow drain of
// hunger and cold that makes every day a decision.
import { PLAYER, FOOD, WORLD } from './config.js';
import { clamp, distance } from './random.js';
import { nearestNode, nearestStructure, isNearLitFire, phaseOf, nodeDisplayName } from './world.js';

export function createPlayer() {
  return {
    x: WORLD.width / 2,
    y: WORLD.height / 2,
    facing: 1, // -1 left, 1 right — the sprite mirrors on it
    health: PLAYER.maxHealth,
    hunger: PLAYER.maxHunger,
    inventory: { wood: 0, stone: 0, berry: 0, leaf: 0, meat: 0, cooked: 0, hide: 0 },
    hasSpear: false,
    hasTorch: false,
    attackCooldown: 0,
    gatherCooldown: 0,
    hurtFlash: 0,
    moving: false,
    walkPhase: 0,
  };
}

export function addToInventory(player, item, count) {
  player.inventory[item] = (player.inventory[item] || 0) + count;
}

/** Move with WASD/arrows; rain slows the castaway, the island edge stops them. */
export function movePlayer(player, input, dt, raining) {
  let dx = 0;
  let dy = 0;
  if (input.left) dx -= 1;
  if (input.right) dx += 1;
  if (input.up) dy -= 1;
  if (input.down) dy += 1;
  const length = Math.hypot(dx, dy);
  player.moving = length > 0;
  if (length === 0) return;
  dx /= length;
  dy /= length;
  const speed = raining ? PLAYER.rainSpeed : PLAYER.speed;
  player.x = clamp(player.x + dx * speed * dt, PLAYER.radius, WORLD.width - PLAYER.radius);
  player.y = clamp(player.y + dy * speed * dt, PLAYER.radius, WORLD.height - PLAYER.radius);
  if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
  player.walkPhase += dt * 10;
}

/**
 * Gather the nearest node in reach: chop a palm for wood, chip a rock for stone, pick a bush
 * for berries and leaves. Returns a short event line for the toast, or null.
 */
export function tryGather(player, world) {
  if (player.gatherCooldown > 0) return null;
  const node = nearestNode(world, player.x, player.y, PLAYER.gatherRange);
  if (!node) return null;
  player.gatherCooldown = PLAYER.gatherTime;
  if (node.kind === 'tree') {
    node.amount -= 1;
    node.regrowIn = 25;
    addToInventory(player, 'wood', 1);
    return { text: `🪵 +1 Wood  (${node.amount} left on this palm)`, sound: 'chop' };
  }
  if (node.kind === 'rock') {
    node.amount -= 1;
    node.regrowIn = 25;
    addToInventory(player, 'stone', 1);
    return { text: `🪨 +1 Stone  (${node.amount} left in this outcrop)`, sound: 'chip' };
  }
  if (node.amount > 0) {
    node.amount -= 1;
    node.regrowIn = 25;
    addToInventory(player, 'berry', 2);
    return { text: `🫐 +2 Berries  (${node.amount} left on this bush)`, sound: 'pickup' };
  }
  node.leaves -= 1;
  node.regrowIn = 25;
  addToInventory(player, 'leaf', 1);
  return { text: `🍃 +1 Leaf  (${node.leaves} left on this bush)`, sound: 'pickup' };
}

/** Eat a berry (Q): a little food now, or nothing if the pouch is empty. */
export function eatBerry(player) {
  if (player.inventory.berry <= 0) return { text: 'No berries — pick a bush first.', sound: 'deny' };
  player.inventory.berry -= 1;
  player.hunger = clamp(player.hunger + FOOD.berryHunger, 0, PLAYER.maxHunger);
  return { text: `🫐 Ate a berry  (+${FOOD.berryHunger} hunger)`, sound: 'eat' };
}

/** Eat cooked meat from the pouch: the best meal on the isle. */
export function eatCooked(player) {
  if (player.inventory.cooked <= 0) return null;
  player.inventory.cooked -= 1;
  player.hunger = clamp(player.hunger + FOOD.cookedHunger, 0, PLAYER.maxHunger);
  return { text: `🍖 Ate cooked meat  (+${FOOD.cookedHunger} hunger)`, sound: 'eat' };
}

/**
 * Cook raw meat at a lit campfire (C): one meat becomes one cooked meal. Raw meat eaten
 * straight is a bad idea — a little food, a little hurt.
 */
export function cookMeatAtFire(player, world) {
  const fire = nearestStructure(world, 'campfire', player.x, player.y, 110);
  if (!fire || !fire.lit) return { text: 'No lit campfire nearby — build one (key 1).', sound: 'deny' };
  if (player.inventory.meat <= 0) return { text: 'No raw meat — hunt a hare with your spear.', sound: 'deny' };
  player.inventory.meat -= 1;
  addToInventory(player, 'cooked', 1);
  return { text: '🍖 Cooked meat over the fire  (+1 cooked meat)', sound: 'cook' };
}

export function eatRawMeat(player) {
  if (player.inventory.meat <= 0) return null;
  player.inventory.meat -= 1;
  player.hunger = clamp(player.hunger + FOOD.rawMeatHunger, 0, PLAYER.maxHunger);
  player.health = clamp(player.health - FOOD.rawMeatDamage, 0, PLAYER.maxHealth);
  return { text: `🥩 Raw meat… risky. (+${FOOD.rawMeatHunger} hunger, −${FOOD.rawMeatDamage} health)`, sound: 'eat' };
}

/** Sleep in a shelter (Z): skip the night, wake at dawn rested but hungry. */
export function sleepInShelter(player, world) {
  const shelter = nearestStructure(world, 'shelter', player.x, player.y, 110);
  if (!shelter) return { text: 'No shelter nearby — build one (key 2).', sound: 'deny' };
  if (phaseOf(world) !== 'night' && phaseOf(world) !== 'dusk') {
    return { text: 'Too early to sleep — the shelter is for the night.', sound: 'deny' };
  }
  player.health = clamp(player.health + 30, 0, PLAYER.maxHealth);
  player.hunger = clamp(player.hunger - 20, 0, PLAYER.maxHunger);
  return { text: '⛺ You slept through the night. Dawn breaks…', sound: 'sleep', slept: true };
}

/**
 * The slow drains: hunger always falls; starving hurts; at night, cold hurts unless the
 * castaway stands by a lit fire or carries a torch. Returns 'starving' | 'cold' | null.
 */
export function applySurvivalDrain(player, world, dt) {
  player.hunger = clamp(player.hunger - PLAYER.hungerPerSecond * dt, 0, PLAYER.maxHunger);
  if (player.hunger <= 0) {
    player.health = clamp(player.health - PLAYER.starveDamagePerSecond * dt, 0, PLAYER.maxHealth);
    return 'starving';
  }
  if (phaseOf(world) === 'night' && !player.hasTorch && !isNearLitFire(world, player.x, player.y, 190)) {
    player.health = clamp(player.health - PLAYER.coldDamagePerSecond * dt, 0, PLAYER.maxHealth);
    return 'cold';
  }
  return null;
}

export function hurtPlayer(player, damage) {
  player.health = clamp(player.health - damage, 0, PLAYER.maxHealth);
  player.hurtFlash = 0.35;
  return player.health <= 0;
}

/** The nearest thing worth gathering, for the on-screen hint ("E — Chop palm"). */
export function gatherHint(player, world) {
  const node = nearestNode(world, player.x, player.y, PLAYER.gatherRange);
  if (!node) return '';
  return `E — ${node.kind === 'tree' ? 'Chop palm' : node.kind === 'rock' ? 'Chip stone' : node.amount > 0 ? 'Pick berries' : 'Gather leaves'} · ${nodeDisplayName(node)}`;
}

export function isAlive(player) {
  return player.health > 0;
}

export function distanceToPlayer(player, x, y) {
  return distance(player.x, player.y, x, y);
}
