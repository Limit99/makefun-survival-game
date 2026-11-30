// Ember Isle — the island itself: its shape, its gatherable nodes, its weather, and the
// day/night clock that drives everything dangerous. No rendering here; main.js draws it.
import { WORLD, DAY_LENGTH, DAY_START, DAY_END, DUSK_END, NIGHT_END, NODE } from './config.js';
import { mulberry32, randomInRange, clamp } from './random.js';

export const NODE_TREE = 'tree';
export const NODE_ROCK = 'rock';
export const NODE_BUSH = 'bush';

const NODE_COUNTS = { [NODE_TREE]: 52, [NODE_ROCK]: 26, [NODE_BUSH]: 22 };
const NODE_MARGIN = 90;
const SPAWN_CLEAR = 260; // keep the landing beach clear so the first minutes are safe

function scatterNodes(rng) {
  const nodes = [];
  let id = 0;
  for (const kind of [NODE_TREE, NODE_ROCK, NODE_BUSH]) {
    for (let i = 0; i < NODE_COUNTS[kind]; i += 1) {
      let x = 0;
      let y = 0;
      let tries = 0;
      do {
        x = randomInRange(rng, NODE_MARGIN, WORLD.width - NODE_MARGIN);
        y = randomInRange(rng, NODE_MARGIN, WORLD.height - NODE_MARGIN);
        tries += 1;
      } while (tries < 20 && Math.hypot(x - WORLD.width / 2, y - WORLD.height / 2) < SPAWN_CLEAR);
      const amount = kind === NODE_TREE ? NODE.treeWood : kind === NODE_ROCK ? NODE.rockStone : NODE.bushBerries;
      nodes.push({ id: id++, kind, x, y, amount, max: amount, leaves: kind === NODE_BUSH ? NODE.bushLeaves : 0, maxLeaves: kind === NODE_BUSH ? NODE.bushLeaves : 0, regrowIn: 0, sway: rng() * Math.PI * 2 });
    }
  }
  return nodes;
}

function scatterDecor(rng) {
  // Grass tufts, pebbles and flowers: pure decoration, drawn cheaply by main.js.
  const decor = [];
  for (let i = 0; i < 420; i += 1) {
    decor.push({
      x: randomInRange(rng, 30, WORLD.width - 30),
      y: randomInRange(rng, 30, WORLD.height - 30),
      kind: rng() < 0.62 ? 'grass' : rng() < 0.5 ? 'pebble' : 'flower',
      size: randomInRange(rng, 2, 6),
      phase: rng() * Math.PI * 2,
    });
  }
  return decor;
}

/** A fresh island from a seed: nodes, decor, morning light, clear sky. */
export function createWorld(seed) {
  const rng = mulberry32(seed);
  return {
    seed,
    time: DAY_START, // fraction of the day cycle, 0..1
    day: 1,
    nodes: scatterNodes(rng),
    decor: scatterDecor(rng),
    structures: [], // { kind: 'campfire' | 'shelter', x, y, lit, flicker }
    weather: { kind: 'clear', until: 40 + rng() * 50, nextIn: 45 + rng() * 60 },
    elapsed: 0,
  };
}

/** Advance the clock and the weather; returns 'dawn' when a new day breaks. */
export function stepWorldClock(world, dt) {
  world.elapsed += dt;
  const before = world.time;
  world.time += dt / DAY_LENGTH;
  if (world.time >= 1) {
    world.time -= 1;
    world.day += 1;
    stepWeather(world, dt);
    return 'dawn';
  }
  stepWeather(world, dt);
  if (before < DAY_END && world.time >= DAY_END) return 'dusk';
  if (before < DUSK_END && world.time >= DUSK_END) return 'nightfall';
  return null;
}

function stepWeather(world, dt) {
  const weather = world.weather;
  if (weather.kind === 'clear') {
    weather.nextIn -= dt;
    if (weather.nextIn <= 0) {
      weather.kind = 'rain';
      weather.until = 18 + Math.random() * 22;
    }
  } else {
    weather.until -= dt;
    if (weather.until <= 0) {
      weather.kind = 'clear';
      weather.nextIn = 50 + Math.random() * 80;
    }
  }
}

/** 'day' | 'dusk' | 'night' | 'dawn' — the phase the HUD names and the wolves obey. */
export function phaseOf(world) {
  if (world.time < DAY_END) return 'day';
  if (world.time < DUSK_END) return 'dusk';
  if (world.time < NIGHT_END) return 'night';
  return 'dawn';
}

export function phaseLabel(world) {
  const t = world.time;
  if (t < 0.18) return 'Morning';
  if (t < 0.38) return 'Midday';
  if (t < DAY_END) return 'Afternoon';
  if (t < DUSK_END) return 'Dusk — wolves wake';
  if (t < NIGHT_END) return 'Night — stay by the fire';
  return 'Dawn — you survived';
}

/** 0 (pitch dark) to 1 (full daylight): how much ambient light the world has. */
export function daylightLevel(world) {
  const t = world.time;
  if (t < DAY_END) return 1;
  if (t < DUSK_END) return 1 - ((t - DAY_END) / (DUSK_END - DAY_END)) * 0.55;
  if (t < NIGHT_END) return 0.16;
  return 0.16 + ((t - NIGHT_END) / (1 - NIGHT_END)) * 0.84;
}

/** Regrow harvested nodes over time so the island never runs dry. */
export function regrowNodes(world, dt) {
  for (const node of world.nodes) {
    if (node.amount < node.max || node.leaves < node.maxLeaves) {
      node.regrowIn -= dt;
      if (node.regrowIn <= 0) {
        if (node.amount < node.max) node.amount += 1;
        if (node.leaves < node.maxLeaves) node.leaves += 1;
        node.regrowIn = NODE.respawnSeconds / 3;
      }
    }
  }
}

export function nearestNode(world, x, y, maxDistance) {
  let best = null;
  let bestDistance = maxDistance;
  for (const node of world.nodes) {
    if (node.amount <= 0 && node.leaves <= 0) continue;
    const d = Math.hypot(node.x - x, node.y - y);
    if (d < bestDistance) {
      bestDistance = d;
      best = node;
    }
  }
  return best;
}

export function nearestStructure(world, kind, x, y, maxDistance) {
  let best = null;
  let bestDistance = maxDistance;
  for (const structure of world.structures) {
    if (structure.kind !== kind) continue;
    const d = Math.hypot(structure.x - x, structure.y - y);
    if (d < bestDistance) {
      bestDistance = d;
      best = structure;
    }
  }
  return best;
}

export function isNearLitFire(world, x, y, radius) {
  for (const structure of world.structures) {
    if (structure.kind === 'campfire' && structure.lit && Math.hypot(structure.x - x, structure.y - y) < radius) return true;
  }
  return false;
}

export function nodeDisplayName(node) {
  if (node.kind === NODE_TREE) return 'Palm tree';
  if (node.kind === NODE_ROCK) return 'Stone outcrop';
  return 'Berry bush';
}

export function clampToWorld(x, y, radius) {
  return {
    x: clamp(x, radius, WORLD.width - radius),
    y: clamp(y, radius, WORLD.height - radius),
  };
}
