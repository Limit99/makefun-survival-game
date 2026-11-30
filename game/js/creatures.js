// Ember Isle — the creatures: timid isle hares to hunt by day, and dusk wolves that own
// the night. Wolves keep away from lit campfires and grow bolder with each passing day.
import { WOLF, HARE, WORLD } from './config.js';
import { mulberry32, randomInRange, clamp, distance } from './random.js';
import { isNearLitFire, phaseOf } from './world.js';

export function createCreatures(seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const hares = [];
  for (let i = 0; i < 7; i += 1) {
    hares.push({
      id: i, kind: 'hare', x: randomInRange(rng, 200, WORLD.width - 200),
      y: randomInRange(rng, 200, WORLD.height - 200),
      health: HARE.health, state: 'graze', stateTime: randomInRange(rng, 1, 4),
      dirX: 0, dirY: 0, hopPhase: rng() * Math.PI * 2,
    });
  }
  return { hares, wolves: [], wolfId: 0, spawnedTonight: 0, respawnIn: 6 };
}

function randomDirection(rng) {
  const angle = rng() * Math.PI * 2;
  return { x: Math.cos(angle), y: Math.sin(angle) };
}

function stepHare(hare, player, dt, rng) {
  hare.stateTime -= dt;
  hare.hopPhase += dt * 8;
  const distToPlayer = distance(hare.x, hare.y, player.x, player.y);
  if (distToPlayer < HARE.fleeRange) {
    hare.state = 'flee';
    hare.stateTime = 0.8;
  }
  if (hare.state === 'flee') {
    const awayX = (hare.x - player.x) / Math.max(distToPlayer, 1);
    const awayY = (hare.y - player.y) / Math.max(distToPlayer, 1);
    hare.x = clamp(hare.x + awayX * HARE.speed * dt, HARE.radius, WORLD.width - HARE.radius);
    hare.y = clamp(hare.y + awayY * HARE.speed * dt, HARE.radius, WORLD.height - HARE.radius);
    if (hare.stateTime <= 0) hare.state = 'graze';
    return;
  }
  if (hare.stateTime <= 0) {
    const dir = randomDirection(rng);
    hare.dirX = dir.x;
    hare.dirY = dir.y;
    hare.state = 'wander';
    hare.stateTime = randomInRange(rng, 1.5, 4);
  }
  if (hare.state === 'wander') {
    hare.x = clamp(hare.x + hare.dirX * HARE.speed * 0.45 * dt, HARE.radius, WORLD.width - HARE.radius);
    hare.y = clamp(hare.y + hare.dirY * HARE.speed * 0.45 * dt, HARE.radius, WORLD.height - HARE.radius);
  }
}

function spawnWolf(creatures, player, world, rng) {
  // Just off screen, in the dark: the camera shows the danger before it arrives.
  const angle = rng() * Math.PI * 2;
  const dist = WOLF.howlRange + rng() * 120;
  const x = clamp(player.x + Math.cos(angle) * dist, WOLF.radius, WORLD.width - WOLF.radius);
  const y = clamp(player.y + Math.sin(angle) * dist, WOLF.radius, WORLD.height - WOLF.radius);
  creatures.wolves.push({
    id: creatures.wolfId++, kind: 'wolf', x, y,
    health: WOLF.health, state: 'stalk', stateTime: randomInRange(rng, 1, 2.5),
    attackCooldown: 0, runPhase: rng() * Math.PI * 2, howled: false,
  });
  creatures.spawnedTonight += 1;
  return true;
}

/**
 * Step every creature. Returns events for toasts and sounds: wolf spawns, howls, bites,
 * deaths, and hare kills (which drop meat and hide into the pouch).
 */
export function stepCreatures(creatures, player, world, dt, onPlayerBitten) {
  const events = [];
  const rng = Math.random;
  const phase = phaseOf(world);

  for (const hare of creatures.hares) stepHare(hare, player, dt, rng);

  // Night brings wolves: two on the first night, one more each night after.
  if (phase === 'night' || phase === 'dusk') {
    const wantTonight = 1 + world.day;
    if (creatures.spawnedTonight < wantTonight) {
      creatures.respawnIn -= dt;
      if (creatures.respawnIn <= 0) {
        creatures.respawnIn = 9 + rng() * 6;
        if (spawnWolf(creatures, player, world, rng)) {
          events.push({ text: '🐺 A howl cuts the dark… a dusk wolf is near!', sound: 'howl', warn: true });
        }
      }
    }
  }
  if (phase === 'day' || phase === 'dawn') {
    // Dawn scatters the pack: surviving wolves slink away.
    if (creatures.wolves.length > 0) {
      creatures.wolves = [];
      events.push({ text: '🌅 Dawn breaks — the wolves melt back into the trees.', sound: 'dawn' });
    }
    creatures.spawnedTonight = 0;
    creatures.respawnIn = 4;
  }

  for (const wolf of creatures.wolves) {
    wolf.runPhase += dt * 9;
    wolf.attackCooldown -= dt;
    const distToPlayer = distance(wolf.x, wolf.y, player.x, player.y);
    const nearFire = isNearLitFire(world, wolf.x, wolf.y, WOLF.fireKeepAway);
    if (nearFire && distToPlayer > 90) {
      // A lit campfire holds the pack at bay: circle it, never close.
      const angle = Math.atan2(wolf.y - player.y, wolf.x - player.x) + dt * 0.5;
      const radius = WOLF.fireKeepAway + 30;
      wolf.x = clamp(player.x + Math.cos(angle) * radius, WOLF.radius, WORLD.width - WOLF.radius);
      wolf.y = clamp(player.y + Math.sin(angle) * radius, WOLF.radius, WORLD.height - WOLF.radius);
      wolf.state = 'circle';
      continue;
    }
    if (wolf.state === 'stalk') {
      wolf.stateTime -= dt;
      const mx = (player.x - wolf.x) / Math.max(distToPlayer, 1);
      const my = (player.y - wolf.y) / Math.max(distToPlayer, 1);
      wolf.x = clamp(wolf.x + mx * WOLF.speed * 0.55 * dt, WOLF.radius, WORLD.width - WOLF.radius);
      wolf.y = clamp(wolf.y + my * WOLF.speed * 0.55 * dt, WOLF.radius, WORLD.height - WOLF.radius);
      if (wolf.stateTime <= 0 || distToPlayer < 260) wolf.state = 'chase';
    } else if (wolf.state === 'chase') {
      const mx = (player.x - wolf.x) / Math.max(distToPlayer, 1);
      const my = (player.y - wolf.y) / Math.max(distToPlayer, 1);
      wolf.x = clamp(wolf.x + mx * WOLF.speed * dt, WOLF.radius, WORLD.width - WOLF.radius);
      wolf.y = clamp(wolf.y + my * WOLF.speed * dt, WOLF.radius, WORLD.height - WOLF.radius);
      if (distToPlayer < WOLF.attackRange + 14 && wolf.attackCooldown <= 0) {
        wolf.attackCooldown = WOLF.attackCooldown;
        const dead = onPlayerBitten(WOLF.damage);
        events.push({ text: dead ? '🐺 The wolf brings you down…' : `🐺 Bitten! −${WOLF.damage} health`, sound: 'bite' });
      }
    }
  }
  return events;
}

/**
 * The player's attack: spear (or fists) in a short arc toward the click. Hares drop meat and
 * hide; wolves drop hide and, sometimes, meat. Returns an event line or null.
 */
export function attackAt(player, creatures, worldX, worldY) {
  if (player.attackCooldown > 0) return null;
  player.attackCooldown = 0.45;
  const damage = player.hasSpear ? 22 : 6;
  const range = 84;
  let best = null;
  let bestDistance = range;
  for (const creature of [...creatures.hares, ...creatures.wolves]) {
    const d = distance(creature.x, creature.y, worldX, worldY);
    const dPlayer = distance(creature.x, creature.y, player.x, player.y);
    if (d < bestDistance + 30 && dPlayer < range + 20 && d < bestDistance) {
      bestDistance = d;
      best = creature;
    }
  }
  if (!best) return { text: player.hasSpear ? '🗡️ The spear whistles through empty air.' : '✊ You swing at nothing.', sound: 'swing' };
  best.health -= damage;
  if (best.health > 0) {
    if (best.kind === 'wolf') best.state = 'chase';
    return { text: `💥 Hit the ${best.kind}! (${best.health} health left)`, sound: 'hit' };
  }
  if (best.kind === 'hare') {
    creatures.hares = creatures.hares.filter((h) => h !== best);
    player.inventory.meat += 1;
    player.inventory.hide += 1;
    return { text: '🐇 Hare caught! +1 meat, +1 hide — cook the meat at a campfire.', sound: 'kill' };
  }
  creatures.wolves = creatures.wolves.filter((w) => w !== best);
  player.inventory.hide += 1;
  const gotMeat = Math.random() < 0.5;
  if (gotMeat) player.inventory.meat += 1;
  return { text: `🐺 Wolf driven off for good! +1 hide${gotMeat ? ', +1 meat' : ''} — the pack will remember.`, sound: 'kill' };
}

/** The nearest wolf, for the red edge-arrow that warns before the danger arrives. */
export function nearestWolf(creatures, player) {
  let best = null;
  let bestDistance = Infinity;
  for (const wolf of creatures.wolves) {
    const d = distance(wolf.x, wolf.y, player.x, player.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = wolf;
    }
  }
  return best ? { wolf: best, distance: bestDistance } : null;
}
