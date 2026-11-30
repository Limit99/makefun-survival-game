// Ember Isle — screenshot scenes behind ?shot=day|night|craft|storm&seed=.
// Each scene plays the real rules forward from a fresh world with a simple autopilot
// (walk to the nearest node, gather it, keep the fire between you and the dark), then
// stages the frame the shot needs — so every screenshot is a real render of real play,
// and the same seed always gives the same frame.
import { PLAYER } from './config.js';
import { phaseOf, nearestNode } from './world.js';
import { movePlayer, tryGather, addToInventory } from './player.js';
import { craftRecipe } from './crafting.js';
import { stepCreatures } from './creatures.js';
import { stepWorldClock, regrowNodes } from './world.js';

const STEP = 1 / 60;
const DAY_SECONDS = 24;
const NIGHT_SECONDS = 96;
const CRAFT_SECONDS = 40;

/** Walk toward the nearest node and gather it; flee a wolf that gets too close. */
function autopilot(game, dt) {
  const { player, world, creatures } = game;
  let wolf = null;
  let wolfDistance = Infinity;
  for (const w of creatures.wolves) {
    const d = Math.hypot(w.x - player.x, w.y - player.y);
    if (d < wolfDistance) { wolfDistance = d; wolf = w; }
  }
  const input = { left: false, right: false, up: false, down: false };
  if (wolf && wolfDistance < 200) {
    const awayX = player.x - wolf.x;
    const awayY = player.y - wolf.y;
    const length = Math.hypot(awayX, awayY) || 1;
    input.left = awayX / length < -0.3;
    input.right = awayX / length > 0.3;
    input.up = awayY / length < -0.3;
    input.down = awayY / length > 0.3;
  } else {
    const node = nearestNode(world, player.x, player.y, 1200);
    if (node) {
      const dx = node.x - player.x;
      const dy = node.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < PLAYER.gatherRange - 6) {
        const event = tryGather(player, world);
        if (event) game.gathered += 1;
      } else {
        input.left = dx / d < -0.3;
        input.right = dx / d > 0.3;
        input.up = dy / d < -0.3;
        input.down = dy / d > 0.3;
      }
    }
  }
  movePlayer(player, input, dt, world.weather.kind === 'rain');
}

/** Run the real step for `seconds`, steering with the autopilot. */
function simulate(game, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    autopilot(game, STEP);
    stepWorldClock(game.world, STEP);
    regrowNodes(game.world, STEP);
    stepCreatures(game.creatures, game.player, game.world, STEP, () => false);
    if (game.player.health <= 0) break;
  }
}

function giveStarterKit(game) {
  addToInventory(game.player, 'wood', 6);
  addToInventory(game.player, 'stone', 4);
  addToInventory(game.player, 'berry', 3);
  addToInventory(game.player, 'leaf', 2);
}

/**
 * Stage the named scene on the live game and return the screen to show.
 * 'day' — morning gathering, world and HUD in full light.
 * 'night' — deep night: campfire lit, wolves circling, torch in hand.
 * 'craft' — midday with a full pouch and the craft panel's recipes affordable.
 * 'storm' — rain at dusk, shelter built, a wolf at the tree line.
 */
export function stageShot(name, game) {
  game.reset();
  if (name === 'night') {
    giveStarterKit(game);
    simulate(game, 14);
    craftRecipe(game.player, game.world, 'campfire');
    craftRecipe(game.player, game.world, 'spear');
    craftRecipe(game.player, game.world, 'torch');
    addToInventory(game.player, 'wood', 4);
    addToInventory(game.player, 'stone', 3);
    addToInventory(game.player, 'meat', 2);
    addToInventory(game.player, 'hide', 1);
    simulate(game, NIGHT_SECONDS);
    game.world.time = 0.78; // deep night, wolves out
    game.creatures.respawnIn = 0.1;
    stepCreatures(game.creatures, game.player, game.world, 0.5, () => false);
    stepCreatures(game.creatures, game.player, game.world, 0.5, () => false);
    // Frame the shot: the castaway back beside the fire, the pack closing in at the
    // edge of the firelight — the threat must be ON screen, not chased off it.
    const fire = game.world.structures.find((s) => s.kind === 'campfire');
    if (fire) {
      game.player.x = fire.x - 70;
      game.player.y = fire.y + 26;
      const spots = [[270, -130], [300, 120], [-290, 90]];
      game.creatures.wolves.forEach((wolf, i) => {
        const spot = spots[i % spots.length];
        wolf.x = fire.x + spot[0];
        wolf.y = fire.y + spot[1];
        wolf.state = 'stalk';
        wolf.stateTime = 2;
      });
    }
    return 'play';
  }
  if (name === 'craft') {
    simulate(game, CRAFT_SECONDS);
    addToInventory(game.player, 'wood', 9);
    addToInventory(game.player, 'stone', 6);
    addToInventory(game.player, 'berry', 5);
    addToInventory(game.player, 'leaf', 5);
    addToInventory(game.player, 'meat', 2);
    craftRecipe(game.player, game.world, 'campfire');
    craftRecipe(game.player, game.world, 'spear');
    return 'play';
  }
  if (name === 'storm') {
    giveStarterKit(game);
    simulate(game, 12);
    addToInventory(game.player, 'wood', 8);
    addToInventory(game.player, 'leaf', 4);
    craftRecipe(game.player, game.world, 'campfire');
    craftRecipe(game.player, game.world, 'shelter');
    game.world.weather.kind = 'rain';
    game.world.weather.until = 30;
    game.world.time = 0.6; // dusk, rain hammering down
    game.creatures.respawnIn = 0.1;
    stepCreatures(game.creatures, game.player, game.world, 0.5, () => false);
    return 'play';
  }
  // Default: 'day' — a fresh morning of real gathering.
  simulate(game, DAY_SECONDS);
  return 'play';
}

export function phaseNameOf(game) {
  return phaseOf(game.world);
}
