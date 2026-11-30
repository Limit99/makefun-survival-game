// Ember Isle — tuning constants. One place holds every number the game balances on,
// so a balance pass touches this file and nothing else.
export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 2600, height: 1800 };

export const DAY_LENGTH = 150; // real seconds for one full day/night cycle
export const DAY_START = 0.06; // fraction of the cycle when a new game begins (morning)
export const DAY_END = 0.58; // daylight ends here; dusk follows
export const DUSK_END = 0.66;
export const NIGHT_END = 0.94; // dawn follows until the cycle wraps

export const PLAYER = {
  speed: 185,
  rainSpeed: 150,
  radius: 16,
  maxHealth: 100,
  maxHunger: 100,
  hungerPerSecond: 0.55, // ~100 hunger over three in-game days
  starveDamagePerSecond: 3.5,
  coldDamagePerSecond: 2.2, // at night, away from any campfire
  attackRange: 84,
  attackCooldown: 0.45,
  fistDamage: 6,
  spearDamage: 22,
  gatherRange: 72,
  gatherTime: 0.45,
};

export const WOLF = {
  speed: 132,
  radius: 15,
  health: 34,
  damage: 9,
  attackRange: 30,
  attackCooldown: 1.1,
  fireKeepAway: 150, // wolves will not close within this of a lit campfire
  howlRange: 700, // spawn distance from the player, just off screen
};

export const HARE = {
  speed: 120,
  radius: 10,
  health: 12,
  fleeRange: 130,
};

export const NODE = {
  treeWood: 3,
  rockStone: 3,
  bushBerries: 3,
  bushLeaves: 2,
  respawnSeconds: 75,
};

// What a craft costs and what it gives. Keys 1-5 match the craft panel order.
export const RECIPES = [
  { id: 'campfire', key: '1', name: '🔥 Campfire', cost: { wood: 5, stone: 3 },
    desc: 'Light, warmth, cooks meat' },
  { id: 'shelter', key: '2', name: '⛺ Shelter', cost: { wood: 8, leaf: 4 },
    desc: 'Sleep (Z) to skip the night' },
  { id: 'spear', key: '3', name: '🗡️ Spear', cost: { wood: 2, stone: 2 },
    desc: 'Hunt hares, fight wolves' },
  { id: 'torch', key: '4', name: '🕯️ Torch', cost: { wood: 2, leaf: 1 },
    desc: 'Carry light through the night' },
  { id: 'bandage', key: '5', name: '🩹 Leaf bandage', cost: { leaf: 3 },
    desc: 'Heal 25 health now' },
];

export const ITEM_LABELS = {
  wood: '🪵 Wood', stone: '🪨 Stone', berry: '🫐 Berry', leaf: '🍃 Leaf',
  meat: '🥩 Meat', cooked: '🍖 Cooked meat', hide: '🦴 Hide',
};

export const FOOD = {
  berryHunger: 14,
  cookedHunger: 38,
  rawMeatHunger: 8, // raw meat is a bad meal: a little food, a little hurt
  rawMeatDamage: 4,
};
