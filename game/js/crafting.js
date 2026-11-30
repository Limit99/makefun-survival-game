// Ember Isle — crafting: the recipes that turn gathering into survival. Every craft is a
// trade: wood spent on a fire is wood not spent on a shelter, and the night decides which
// one you needed.
import { RECIPES } from './config.js';
import { addToInventory } from './player.js';

export { RECIPES };

export function canAfford(player, recipe) {
  for (const [item, count] of Object.entries(recipe.cost)) {
    if ((player.inventory[item] || 0) < count) return false;
  }
  return true;
}

export function costText(recipe) {
  return Object.entries(recipe.cost)
    .map(([item, count]) => `${count} ${item}`)
    .join(' + ');
}

function payCost(player, recipe) {
  for (const [item, count] of Object.entries(recipe.cost)) {
    player.inventory[item] -= count;
  }
}

/**
 * Craft by recipe id. Structures land beside the castaway; the spear and torch are carried;
 * the bandage heals on the spot. Returns a toast event or null.
 */
export function craftRecipe(player, world, recipeId) {
  const recipe = RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return null;
  if (recipeId === 'spear' && player.hasSpear) return { text: 'You already carry a spear.', sound: 'deny' };
  if (recipeId === 'torch' && player.hasTorch) return { text: 'You already carry a torch.', sound: 'deny' };
  if (!canAfford(player, recipe)) {
    return { text: `Need ${costText(recipe)} to craft ${recipe.name}.`, sound: 'deny' };
  }
  payCost(player, recipe);
  if (recipeId === 'campfire') {
    world.structures.push({ kind: 'campfire', x: player.x + 44, y: player.y + 30, lit: true, flicker: Math.random() * 10 });
    return { text: '🔥 Campfire built! Its light holds the wolves back — cook meat here (C).', sound: 'craft' };
  }
  if (recipeId === 'shelter') {
    world.structures.push({ kind: 'shelter', x: player.x - 60, y: player.y + 34, lit: false, flicker: 0 });
    return { text: '⛺ Shelter built! Press Z beside it at night to sleep till dawn.', sound: 'craft' };
  }
  if (recipeId === 'spear') {
    player.hasSpear = true;
    return { text: '🗡️ Spear crafted! Click a hare to hunt, a wolf to defend yourself.', sound: 'craft' };
  }
  if (recipeId === 'torch') {
    player.hasTorch = true;
    return { text: '🕯️ Torch lit! It keeps the night cold off while you carry it.', sound: 'craft' };
  }
  // bandage
  player.health = Math.min(player.health + 25, 100);
  return { text: '🩹 Bandage applied. +25 health.', sound: 'heal' };
}
