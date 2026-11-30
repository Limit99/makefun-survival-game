// Ember Isle — the game itself: state, the loop, input, camera, and every pixel of the
// painted island. The modules do one job each; this file wires them together.
import { VIEW, WORLD, PLAYER, DAY_LENGTH } from './config.js';
import { createWorld, stepWorldClock, regrowNodes, phaseOf, daylightLevel, isNearLitFire, nearestStructure } from './world.js';
import { createPlayer, movePlayer, tryGather, eatBerry, eatCooked, eatRawMeat, cookMeatAtFire, sleepInShelter, applySurvivalDrain, hurtPlayer, gatherHint, isAlive } from './player.js';
import { createCreatures, stepCreatures, attackAt, nearestWolf } from './creatures.js';
import { craftRecipe, RECIPES } from './crafting.js';
import { buildInventoryChips, buildCraftPanel, updateHud, showToast, showWarning, hideWarning, showTitleScreen, showGameScreen, showGameOverScreen, announceStatus } from './hud.js';
import { playSound, setMuted, isMuted } from './audio.js';
import { stageShot } from './shots.js';
import { clamp, distance } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const lightCanvas = document.createElement('canvas');
lightCanvas.width = VIEW.width;
lightCanvas.height = VIEW.height;
const lightCtx = lightCanvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '20261201');
const shotName = params.get('shot') || '';

const game = {
  world: createWorld(seed),
  player: createPlayer(),
  creatures: createCreatures(seed),
  screen: 'title', // 'title' | 'play' | 'over'
  paused: false,
  camera: { x: 0, y: 0 },
  gathered: 0,
  craftsBuilt: 0,
  wolvesDrivenOff: 0,
  deathReason: '',
  floaters: [], // { x, y, text, life, color } — instant pickup feedback
  moveTarget: null,
  rainDrops: [],
  time: 0,
  reset() {
    this.world = createWorld(seed);
    this.player = createPlayer();
    this.creatures = createCreatures(seed);
    this.gathered = 0;
    this.craftsBuilt = 0;
    this.wolvesDrivenOff = 0;
    this.deathReason = '';
    this.floaters = [];
    this.moveTarget = null;
  },
};

const input = { left: false, right: false, up: false, down: false };

function addFloater(x, y, text, color) {
  game.floaters.push({ x, y, text, life: 1.1, color: color || '#ffd94d' });
  if (game.floaters.length > 24) game.floaters.shift();
}

function handleEvent(event) {
  if (!event) return;
  if (event.sound) playSound(event.sound);
  if (event.text) {
    showToast(event.text);
    if (event.text.startsWith('🪵') || event.text.startsWith('🪨') || event.text.startsWith('🫐') || event.text.startsWith('🍃')) {
      addFloater(game.player.x, game.player.y - 30, event.text.split(' ')[1] || '+1', '#ffe9a8');
    }
  }
  if (event.warn) showWarning('🐺 Wolves are near — get to your fire!');
  if (event.slept) {
    game.world.time = 0.02;
    game.world.day += 1;
    game.creatures.wolves = [];
    game.creatures.spawnedTonight = 0;
    showToast(`🌅 Day ${game.world.day} — you slept through the night.`);
  }
}

function applyGather() {
  const event = tryGather(game.player, game.world);
  if (event) {
    game.gathered += 1;
    handleEvent(event);
  }
}

function applyAttack(worldX, worldY) {
  const beforeWolves = game.creatures.wolves.length;
  const event = attackAt(game.player, game.creatures, worldX, worldY);
  if (game.creatures.wolves.length < beforeWolves) game.wolvesDrivenOff += 1;
  handleEvent(event);
}

function applyCraft(recipeId) {
  const event = craftRecipe(game.player, game.world, recipeId);
  if (event && event.sound === 'craft') game.craftsBuilt += 1;
  handleEvent(event);
}

function die(reason) {
  game.screen = 'over';
  game.deathReason = reason;
  playSound('over');
  showGameOverScreen(game, reason);
  announceStatus(`Game over. You survived ${game.world.day - 1} nights on Ember Isle.`);
}

function step(dt) {
  const { player, world, creatures } = game;
  player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  player.gatherCooldown = Math.max(0, player.gatherCooldown - dt);
  player.hurtFlash = Math.max(0, player.hurtFlash - dt);

  // Click-to-move: walk to the tapped spot until keys take over.
  if (game.moveTarget && !input.left && !input.right && !input.up && !input.down) {
    const dx = game.moveTarget.x - player.x;
    const dy = game.moveTarget.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d < 12) game.moveTarget = null;
    else {
      const keys = { left: dx < -8, right: dx > 8, up: dy < -8, down: dy > 8 };
      movePlayer(player, keys, dt, world.weather.kind === 'rain');
    }
  } else {
    movePlayer(player, input, dt, world.weather.kind === 'rain');
  }

  const clockEvent = stepWorldClock(world, dt);
  if (clockEvent === 'dusk') showToast('🌇 Dusk falls — the wolves will wake soon. Get to your fire!');
  if (clockEvent === 'nightfall') showWarning('🌙 Night has fallen. Stay by the fire!');
  if (clockEvent === 'dawn') {
    showToast(`🌅 Day ${world.day} — you survived the night!`);
    hideWarning();
  }
  regrowNodes(world, dt);

  const drain = applySurvivalDrain(player, world, dt);
  if (drain === 'starving') showWarning('🍖 Starving! Eat berries (Q) or cooked meat!');
  if (drain === 'cold') showWarning('🥶 Freezing in the dark! Light a fire or carry a torch!');

  const events = stepCreatures(creatures, player, world, dt, (damage) => {
    const dead = hurtPlayer(player, damage);
    if (dead) die('wolves');
    return dead;
  });
  for (const event of events) handleEvent(event);

  if (!isAlive(player)) {
    if (game.screen === 'play') die(game.deathReason || (player.hunger <= 0 ? 'starved' : 'cold'));
    return;
  }

  // Rain streaks for the weather layer.
  if (world.weather.kind === 'rain') {
    for (let i = 0; i < 3; i += 1) {
      game.rainDrops.push({ x: Math.random() * VIEW.width, y: -10, speed: 520 + Math.random() * 200 });
    }
  }
  for (const drop of game.rainDrops) drop.y += drop.speed * dt;
  game.rainDrops = game.rainDrops.filter((d) => d.y < VIEW.height + 10);

  for (const floater of game.floaters) {
    floater.y -= 26 * dt;
    floater.life -= dt;
  }
  game.floaters = game.floaters.filter((f) => f.life > 0);

  game.camera.x = clamp(player.x - VIEW.width / 2, 0, WORLD.width - VIEW.width);
  game.camera.y = clamp(player.y - VIEW.height / 2, 0, WORLD.height - VIEW.height);
}

// ---- rendering ---------------------------------------------------------------

function drawGround() {
  const { x: cx, y: cy } = game.camera;
  // Ocean.
  const ocean = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  ocean.addColorStop(0, '#1b6f8f');
  ocean.addColorStop(1, '#0f4a68');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Island: sand ring, then grass heart.
  ctx.fillStyle = '#e8d29a';
  roundRect(-cx + 40, -cy + 40, WORLD.width - 80, WORLD.height - 80, 220);
  ctx.fill();
  const grass = ctx.createLinearGradient(-cx, -cy, -cx + WORLD.width, -cy + WORLD.height);
  grass.addColorStop(0, '#4d8a3f');
  grass.addColorStop(0.5, '#3f7d33');
  grass.addColorStop(1, '#579a44');
  ctx.fillStyle = grass;
  roundRect(-cx + 110, -cy + 110, WORLD.width - 220, WORLD.height - 220, 180);
  ctx.fill();
  // Foam lapping the beach.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 26; i += 1) {
    const angle = (i / 26) * Math.PI * 2 + game.time * 0.12;
    const fx = WORLD.width / 2 + Math.cos(angle) * (WORLD.width / 2 - 70) - cx;
    const fy = WORLD.height / 2 + Math.sin(angle) * (WORLD.height / 2 - 70) - cy;
    ctx.beginPath();
    ctx.arc(fx, fy, 3 + Math.sin(game.time * 2 + i) * 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grass tufts, pebbles, flowers.
  for (const decor of game.world.decor) {
    const dx = decor.x - cx;
    const dy = decor.y - cy;
    if (dx < -20 || dx > VIEW.width + 20 || dy < -20 || dy > VIEW.height + 20) continue;
    if (decor.kind === 'grass') {
      ctx.strokeStyle = '#2c5c22';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx - 3, dy - 7 - Math.sin(game.time + decor.phase) * 1.5);
      ctx.moveTo(dx + 2, dy);
      ctx.lineTo(dx + 3, dy - 8);
      ctx.stroke();
    } else if (decor.kind === 'pebble') {
      ctx.fillStyle = '#9aa38f';
      ctx.beginPath();
      ctx.arc(dx, dy, decor.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#ff8fb3';
      ctx.beginPath();
      ctx.arc(dx, dy, decor.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.arc(dx, dy, decor.size * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawNode(node) {
  const { x: cx, y: cy } = game.camera;
  const x = node.x - cx;
  const y = node.y - cy;
  if (x < -80 || x > VIEW.width + 80 || y < -80 || y > VIEW.height + 80) return;
  ctx.save();
  ctx.translate(x, y);
  if (node.kind === 'tree') {
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(4, -22, 10 + Math.sin(game.time + node.sway) * 3, -40);
    ctx.stroke();
    ctx.fillStyle = '#2f7a2a';
    for (const [ox, oy, r] of [[-16, -44, 17], [14, -46, 17], [0, -56, 19]]) {
      ctx.beginPath();
      ctx.arc(ox + Math.sin(game.time + node.sway) * 2, oy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#8a5a2b';
    ctx.beginPath(); ctx.arc(-8, -34, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, -30, 3.5, 0, Math.PI * 2); ctx.fill();
    if (node.amount <= 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 11px Trebuchet MS';
      ctx.textAlign = 'center';
      ctx.fillText('regrowing…', 0, 18);
    }
  } else if (node.kind === 'rock') {
    ctx.fillStyle = '#8d9299';
    ctx.beginPath();
    ctx.moveTo(-22, 8); ctx.lineTo(-14, -16); ctx.lineTo(4, -22); ctx.lineTo(22, -6); ctx.lineTo(18, 10); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b9bec4';
    ctx.beginPath();
    ctx.moveTo(-14, -16); ctx.lineTo(4, -22); ctx.lineTo(12, -8); ctx.lineTo(-6, -6); ctx.closePath();
    ctx.fill();
    if (node.amount <= 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 11px Trebuchet MS';
      ctx.textAlign = 'center';
      ctx.fillText('regrowing…', 0, 26);
    }
  } else {
    ctx.fillStyle = '#2c6b24';
    ctx.beginPath(); ctx.arc(-10, 0, 13, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(10, -2, 14, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -10, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e23b6b';
    const berries = Math.max(node.amount, 0);
    for (let i = 0; i < berries; i += 1) {
      ctx.beginPath();
      ctx.arc(-12 + i * 11, -4 + (i % 2) * 8, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (berries === 0 && node.leaves > 0) {
      ctx.fillStyle = '#7dc383';
      ctx.font = 'bold 11px Trebuchet MS';
      ctx.textAlign = 'center';
      ctx.fillText('leaves left', 0, 22);
    }
  }
  ctx.restore();
}

function drawStructure(structure) {
  const { x: cx, y: cy } = game.camera;
  const x = structure.x - cx;
  const y = structure.y - cy;
  if (x < -120 || x > VIEW.width + 120 || y < -120 || y > VIEW.height + 120) return;
  if (structure.kind === 'campfire') {
    const flicker = Math.sin(game.time * 9 + structure.flicker) * 3;
    ctx.fillStyle = 'rgba(255,170,60,0.22)';
    ctx.beginPath(); ctx.arc(x, y - 6, 52 + flicker, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a7f85';
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 20, y + Math.sin(a) * 9, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#6b4423';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - 12, y + 4); ctx.lineTo(x + 12, y - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 12, y + 4); ctx.lineTo(x - 12, y - 2); ctx.stroke();
    if (structure.lit) {
      ctx.fillStyle = '#ff7a1a';
      ctx.beginPath();
      ctx.moveTo(x, y - 30 - flicker);
      ctx.quadraticCurveTo(x + 12, y - 12, x + 6, y);
      ctx.quadraticCurveTo(x, y + 4, x - 6, y);
      ctx.quadraticCurveTo(x - 12, y - 12, x, y - 30 - flicker);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.moveTo(x, y - 20 - flicker);
      ctx.quadraticCurveTo(x + 7, y - 8, x + 3, y);
      ctx.quadraticCurveTo(x, y + 3, x - 3, y);
      ctx.quadraticCurveTo(x - 7, y - 8, x, y - 20 - flicker);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#a9804f';
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 12); ctx.lineTo(x, y - 30); ctx.lineTo(x + 34, y + 12); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7a5a34';
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 12); ctx.lineTo(x, y - 8); ctx.lineTo(x + 12, y + 12); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4326';
    ctx.beginPath(); ctx.arc(x, y + 12, 10, Math.PI, 0); ctx.fill();
  }
}

function drawCreature(creature) {
  const { x: cx, y: cy } = game.camera;
  const x = creature.x - cx;
  const y = creature.y - cy;
  if (x < -80 || x > VIEW.width + 80 || y < -80 || y > VIEW.height + 80) return;
  ctx.save();
  ctx.translate(x, y);
  if (creature.kind === 'hare') {
    const hop = creature.state === 'flee' ? Math.abs(Math.sin(creature.hopPhase)) * 6 : Math.abs(Math.sin(creature.hopPhase)) * 2;
    ctx.translate(0, -hop);
    ctx.fillStyle = '#c9a06a';
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(11, -5, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9a06a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, -11); ctx.lineTo(7, -22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(13, -11); ctx.lineTo(13, -22); ctx.stroke();
    ctx.fillStyle = '#241a08';
    ctx.beginPath(); ctx.arc(14, -6, 1.6, 0, Math.PI * 2); ctx.fill();
  } else {
    const run = Math.abs(Math.sin(creature.runPhase)) * 3;
    ctx.translate(0, -run);
    ctx.fillStyle = '#3a3f4a';
    ctx.beginPath(); ctx.ellipse(0, 0, 20, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(19, -6, 10, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(13, -14); ctx.lineTo(15, -22); ctx.lineTo(19, -14); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(21, -14); ctx.lineTo(24, -22); ctx.lineTo(27, -14); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-18, -2); ctx.quadraticCurveTo(-30, -8, -28, -16); ctx.stroke();
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(22, -8, 2.2, 0, Math.PI * 2); ctx.fill();
    if (creature.health < 34) {
      ctx.fillStyle = '#e23b3b';
      ctx.fillRect(-14, -24, 28, 4);
      ctx.fillStyle = '#7dff8a';
      ctx.fillRect(-14, -24, 28 * (creature.health / 34), 4);
    }
  }
  ctx.restore();
}

function drawPlayer() {
  const { player } = game;
  const { x: cx, y: cy } = game.camera;
  const x = player.x - cx;
  const y = player.y - cy;
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3 : 0;
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 14 + bob, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  if (player.hurtFlash > 0) ctx.globalAlpha = 0.55 + Math.sin(game.time * 30) * 0.3;
  // Legs, body, head — a castaway in a teal shirt and a straw hat.
  ctx.fillStyle = '#2b3a4a';
  ctx.fillRect(-7, 2, 6, 12);
  ctx.fillRect(1, 2, 6, 12);
  ctx.fillStyle = '#2e8f86';
  ctx.beginPath(); ctx.arc(0, -4, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath(); ctx.arc(0, -20, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d8a24a';
  ctx.beginPath(); ctx.ellipse(0, -24, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a18';
  ctx.beginPath(); ctx.arc(0, -22, 8, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#241a08';
  ctx.beginPath(); ctx.arc(-4 * player.facing, -20, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(4 * player.facing, -20, 1.6, 0, Math.PI * 2); ctx.fill();
  if (player.hasSpear) {
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(12 * player.facing, 10);
    ctx.lineTo(20 * player.facing, -34);
    ctx.stroke();
    ctx.fillStyle = '#cfd6dd';
    ctx.beginPath();
    ctx.moveTo(20 * player.facing, -34);
    ctx.lineTo(16 * player.facing, -26);
    ctx.lineTo(24 * player.facing, -26);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawNightLight() {
  const daylight = daylightLevel(game.world);
  const darkness = (1 - daylight) * 0.82;
  if (darkness <= 0.02) return;
  lightCtx.clearRect(0, 0, VIEW.width, VIEW.height);
  lightCtx.globalCompositeOperation = 'source-over';
  lightCtx.fillStyle = `rgba(5, 9, 34, ${darkness})`;
  lightCtx.fillRect(0, 0, VIEW.width, VIEW.height);
  lightCtx.globalCompositeOperation = 'destination-out';
  const punchLight = (worldX, worldY, radius) => {
    const x = worldX - game.camera.x;
    const y = worldY - game.camera.y;
    const gradient = lightCtx.createRadialGradient(x, y, 10, x, y, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(0.7, 'rgba(0,0,0,0.75)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    lightCtx.fillStyle = gradient;
    lightCtx.beginPath();
    lightCtx.arc(x, y, radius, 0, Math.PI * 2);
    lightCtx.fill();
  };
  punchLight(game.player.x, game.player.y, game.player.hasTorch ? 220 : 110);
  for (const structure of game.world.structures) {
    if (structure.kind === 'campfire' && structure.lit) {
      punchLight(structure.x, structure.y, game.world.weather.kind === 'rain' ? 210 : 280);
    }
  }
  ctx.drawImage(lightCanvas, 0, 0);
}

function drawRain() {
  if (game.world.weather.kind !== 'rain') return;
  ctx.strokeStyle = 'rgba(190, 215, 255, 0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (const drop of game.rainDrops) {
    ctx.moveTo(drop.x, drop.y);
    ctx.lineTo(drop.x - 4, drop.y + 14);
  }
  ctx.stroke();
}

function drawEdgeWarnings() {
  const nearest = nearestWolf(game.creatures, game.player);
  if (!nearest || nearest.distance < 420) return;
  const { x: cx, y: cy } = game.camera;
  const angle = Math.atan2(nearest.wolf.y - game.player.y, nearest.wolf.x - game.player.x);
  const px = game.player.x - cx + Math.cos(angle) * 300;
  const py = game.player.y - cy + Math.sin(angle) * 210;
  const ax = clamp(px, 40, VIEW.width - 40);
  const ay = clamp(py, 40, VIEW.height - 40);
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.moveTo(14, 0); ctx.lineTo(-10, -10); ctx.lineTo(-4, 0); ctx.lineTo(-10, 10); ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#ff8a80';
  ctx.font = 'bold 13px Trebuchet MS';
  ctx.textAlign = 'center';
  ctx.fillText('🐺 wolf', ax, ay + 26);
}

function drawFloaters() {
  ctx.font = 'bold 15px Trebuchet MS';
  ctx.textAlign = 'center';
  for (const floater of game.floaters) {
    ctx.globalAlpha = Math.max(floater.life, 0);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x - game.camera.x, floater.y - game.camera.y);
  }
  ctx.globalAlpha = 1;
}

function drawHint() {
  if (game.screen !== 'play') return;
  const hint = gatherHint(game.player, game.world);
  const fire = nearestStructure(game.world, 'campfire', game.player.x, game.player.y, 110);
  const shelter = nearestStructure(game.world, 'shelter', game.player.x, game.player.y, 110);
  let line = hint;
  if (!line && fire) line = 'C — Cook meat at the fire';
  if (!line && shelter && (phaseOf(game.world) === 'night' || phaseOf(game.world) === 'dusk')) line = 'Z — Sleep in the shelter';
  if (!line && game.player.inventory.berry > 0) line = 'Q — Eat a berry';
  if (!line) return;
  ctx.font = 'bold 15px Trebuchet MS';
  ctx.textAlign = 'center';
  const width = ctx.measureText(line).width + 24;
  ctx.fillStyle = 'rgba(12,26,20,0.78)';
  roundRect(VIEW.width / 2 - width / 2, VIEW.height - 64, width, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#fff8e7';
  ctx.fillText(line, VIEW.width / 2, VIEW.height - 44);
}

function render() {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  drawGround();
  for (const node of game.world.nodes) drawNode(node);
  for (const structure of game.world.structures) drawStructure(structure);
  for (const hare of game.creatures.hares) drawCreature(hare);
  for (const wolf of game.creatures.wolves) drawCreature(wolf);
  drawPlayer();
  drawFloaters();
  drawNightLight();
  drawRain();
  drawEdgeWarnings();
  drawHint();
  if (game.paused) {
    ctx.fillStyle = 'rgba(6,14,10,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.fillStyle = '#fff8e7';
    ctx.font = 'bold 42px Trebuchet MS';
    ctx.textAlign = 'center';
    ctx.fillText('⏸ Paused — press P to continue', VIEW.width / 2, VIEW.height / 2);
  }
}

// ---- input -------------------------------------------------------------------

function canvasPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.width / rect.width),
    y: (event.clientY - rect.top) * (VIEW.height / rect.height),
  };
}

function worldPosition(event) {
  const pos = canvasPosition(event);
  return { x: pos.x + game.camera.x, y: pos.y + game.camera.y };
}

canvas.addEventListener('click', (event) => {
  if (game.screen !== 'play' || game.paused) return;
  const worldPos = worldPosition(event);
  const player = game.player;
  // Click a creature in reach to attack it; click a node in reach to gather it;
  // otherwise walk to the tapped spot.
  let targetCreature = null;
  let bestD = 46;
  for (const creature of [...game.creatures.hares, ...game.creatures.wolves]) {
    const d = distance(creature.x, creature.y, worldPos.x, worldPos.y);
    if (d < bestD) { bestD = d; targetCreature = creature; }
  }
  if (targetCreature && distance(targetCreature.x, targetCreature.y, player.x, player.y) < PLAYER.attackRange + 30) {
    applyAttack(worldPos.x, worldPos.y);
    return;
  }
  const node = game.world.nodes.find((n) => (n.amount > 0 || n.leaves > 0) && distance(n.x, n.y, worldPos.x, worldPos.y) < 46);
  if (node && distance(node.x, node.y, player.x, player.y) < PLAYER.gatherRange + 14) {
    applyGather();
    return;
  }
  game.moveTarget = worldPos;
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'arrowleft' || key === 'a') input.left = true;
  if (key === 'arrowright' || key === 'd') input.right = true;
  if (key === 'arrowup' || key === 'w') input.up = true;
  if (key === 'arrowdown' || key === 's') input.down = true;
  if (event.repeat) return;
  if (game.screen !== 'play') return;
  if (key === 'e') applyGather();
  if (key === ' ') applyAttack(game.player.x + game.player.facing * 40, game.player.y);
  if (key === 'q') {
    const event = game.player.inventory.cooked > 0 ? eatCooked(game.player) : eatBerry(game.player);
    handleEvent(event);
  }
  if (key === 'c') handleEvent(cookMeatAtFire(game.player, game.world));
  if (key === 'z') handleEvent(sleepInShelter(game.player, game.world));
  if (key === 'p') {
    game.paused = !game.paused;
    showToast(game.paused ? '⏸ Paused' : '▶ Back to the isle');
  }
  if (key === 'm') {
    setMuted(!isMuted());
    showToast(isMuted() ? '🔇 Sound off' : '🔊 Sound on');
  }
  const recipe = RECIPES.find((r) => r.key === key);
  if (recipe) applyCraft(recipe.id);
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'arrowleft' || key === 'a') input.left = false;
  if (key === 'arrowright' || key === 'd') input.right = false;
  if (key === 'arrowup' || key === 'w') input.up = false;
  if (key === 'arrowdown' || key === 's') input.down = false;
});

document.getElementById('start-button').addEventListener('click', () => {
  game.reset();
  game.screen = 'play';
  showGameScreen();
  updateHud(game);
  showToast('🌴 You washed up on Ember Isle. Gather wood, stone and berries!');
  announceStatus('Day 1 on Ember Isle. Gather wood, stone and berries; craft a campfire before night.');
});

document.getElementById('restart-button').addEventListener('click', () => {
  game.reset();
  game.screen = 'play';
  showGameScreen();
  updateHud(game);
  showToast('🌴 Washed up again — this time, build the fire first.');
});

// ---- main loop ---------------------------------------------------------------

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  game.time += dt;
  if (game.screen === 'play' && !game.paused) {
    step(dt);
    updateHud(game);
  }
  render();
  requestAnimationFrame(frame);
}

// The HUD's chips and craft rows must exist before any updateHud call: the screenshot
// scenes stage real play and refresh the HUD before the first frame.
buildInventoryChips();
buildCraftPanel();

// Screenshot scenes (?shot=day|night|craft|storm) skip the title and stage real play.
if (shotName) {
  game.reset();
  stageShot(shotName, game);
  game.screen = 'play';
  showGameScreen();
  updateHud(game);
} else {
  showTitleScreen();
}
updateHud(game);
requestAnimationFrame(frame);

// Playtest hook: window.__emberIsle exposes live state for automated checks.
window.__emberIsle = { game, input, phaseOf, daylightLevel };
