// Ember Isle — the HUD: health and hunger bars, the day/night clock, the inventory chips,
// the craft panel, toasts and the title / game-over screens. All DOM, in the same palette
// as the painted world, so a screenshot reads at a glance.
import { RECIPES, ITEM_LABELS } from './config.js';
import { canAfford, costText } from './crafting.js';
import { phaseOf, phaseLabel, daylightLevel } from './world.js';

const $ = (id) => document.getElementById(id);
let toastTimer = null;
let warnTimer = null;

const INVENTORY_ORDER = ['wood', 'stone', 'berry', 'leaf', 'meat', 'cooked', 'hide'];

export function buildInventoryChips() {
  const box = $('hud-inventory');
  box.innerHTML = '';
  for (const item of INVENTORY_ORDER) {
    const chip = document.createElement('div');
    chip.className = 'inv-chip zero';
    chip.id = `inv-${item}`;
    chip.innerHTML = `${ITEM_LABELS[item]} <span class="count">0</span>`;
    box.appendChild(chip);
  }
}

export function buildCraftPanel() {
  const list = $('craft-list');
  list.innerHTML = '';
  for (const recipe of RECIPES) {
    const row = document.createElement('div');
    row.className = 'craft-row cant';
    row.id = `craft-${recipe.id}`;
    row.innerHTML = `<span><span class="key">${recipe.key}</span>${recipe.name}</span><span class="cost">${costText(recipe)}</span>`;
    row.title = recipe.desc;
    list.appendChild(row);
  }
}

/** Refresh every bar, chip, clock hand and craft row from the live game state. */
export function updateHud(game) {
  const { player, world } = game;
  $('health-fill').style.width = `${player.health}%`;
  $('health-num').textContent = Math.ceil(player.health);
  $('hunger-fill').style.width = `${player.hunger}%`;
  $('hunger-num').textContent = Math.ceil(player.hunger);
  for (const item of INVENTORY_ORDER) {
    const chip = $(`inv-${item}`);
    const count = player.inventory[item] || 0;
    chip.querySelector('.count').textContent = count;
    chip.classList.toggle('zero', count === 0);
  }
  for (const recipe of RECIPES) {
    const row = $(`craft-${recipe.id}`);
    const affordable = canAfford(player, recipe);
    row.classList.toggle('can', affordable);
    row.classList.toggle('cant', !affordable);
  }
  $('day-label').textContent = `Day ${world.day}`;
  $('phase-label').textContent = phaseLabel(world);
  const phase = phaseOf(world);
  $('clock-face').classList.toggle('night', phase === 'night' || phase === 'dusk');
  $('clock-hand').style.transform = `rotate(${world.time * 360}deg)`;
  const raining = world.weather.kind === 'rain';
  $('weather-icon').textContent = raining ? '🌧️' : phase === 'night' ? '🌙' : phase === 'dusk' ? '🌇' : '☀️';
  $('weather-label').textContent = raining ? 'Rain — cold, slow' : phase === 'night' ? 'Night' : phase === 'dusk' ? 'Dusk' : 'Clear';
  $('weather-label').textContent += ` · ${Math.round(daylightLevel(world) * 100)}% light`;
}

let lastToastText = '';
export function showToast(text, holdMs = 2600) {
  if (!text) return;
  const toast = $('toast');
  toast.textContent = text;
  toast.classList.add('show');
  lastToastText = text;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), holdMs);
}

export function showWarning(text, holdMs = 3200) {
  const warn = $('warn');
  warn.textContent = text;
  warn.classList.add('show');
  if (warnTimer) clearTimeout(warnTimer);
  warnTimer = setTimeout(() => warn.classList.remove('show'), holdMs);
}

export function hideWarning() {
  $('warn').classList.remove('show');
}

export function lastToast() {
  return lastToastText;
}

export function showTitleScreen() {
  $('title-screen').classList.remove('hidden');
  $('gameover-screen').classList.add('hidden');
  $('hud').classList.add('hidden');
}

export function showGameScreen() {
  $('title-screen').classList.add('hidden');
  $('gameover-screen').classList.add('hidden');
  $('hud').classList.remove('hidden');
}

export function showGameOverScreen(game, reason) {
  const crafts = game.craftsBuilt;
  const wolves = game.wolvesDrivenOff;
  $('gameover-title').textContent = reason === 'starved'
    ? '🍖 Hunger wins this round'
    : reason === 'cold'
      ? '🥶 The cold night claims you'
      : '🌙 The isle claims another';
  $('gameover-stats').innerHTML =
    `You survived <b>${game.world.day - 1} night${game.world.day - 1 === 1 ? '' : 's'}</b> on Ember Isle.<br>` +
    `Gathered <b>${game.gathered}</b> resources · built <b>${crafts}</b> ${crafts === 1 ? 'thing' : 'things'} · drove off <b>${wolves}</b> ${wolves === 1 ? 'wolf' : 'wolves'}.<br>` +
    `The fire is still warm. Try again?`;
  $('gameover-screen').classList.remove('hidden');
  $('hud').classList.add('hidden');
}

export function announceStatus(text) {
  $('status').textContent = text;
}
