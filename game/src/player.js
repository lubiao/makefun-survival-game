// Ember Isle — the castaway. Movement, gathering, fighting and the three meters
// (health, hunger, warmth) live here; the world only asks this file what the player
// is doing and what it costs.
import {
  PLAYER_SPEED, PLAYER_RADIUS, PLAYER_MAX_HEALTH, PLAYER_MAX_HUNGER, PLAYER_MAX_WARMTH,
  HUNGER_DRAIN_PER_SECOND, WARMTH_DRAIN_NIGHT, WARMTH_DRAIN_RAIN,
  STARVE_DAMAGE_PER_SECOND, FREEZE_DAMAGE_PER_SECOND,
  CHOP_SECONDS, MINE_SECONDS, PICK_SECONDS, ATTACK_SECONDS, ATTACK_RANGE, GATHER_RANGE,
  FIRE_LIGHT_RADIUS,
} from './config.js';
import { NODE_TREE, NODE_ROCK, NODE_BUSH } from './island.js';

export function makePlayer(spawn) {
  return {
    x: spawn.x,
    y: spawn.y,
    vx: 0,
    vy: 0,
    facing: 1, // 1 right, -1 left
    moving: false,
    health: PLAYER_MAX_HEALTH,
    hunger: PLAYER_MAX_HUNGER,
    warmth: PLAYER_MAX_WARMTH,
    // What the player is doing right now, and its target.
    action: null, // { kind: 'chop'|'mine'|'pick'|'attack', target, t }
    swing: 0, // attack/chop swing animation 0..1
    hurtFlash: 0,
    // Inventory: item id -> count. Hotbar order is the display order.
    items: { wood: 0, stone: 0, fiber: 0, berry: 0, meat: 0, cooked: 0 },
    tools: { axe: false, spear: false, torch: false },
    selected: 'axe',
    dead: false,
  };
}

export function playerHas(player, item, count) {
  if (item === 'axe' || item === 'spear' || item === 'torch') return player.tools[item];
  return (player.items[item] ?? 0) >= count;
}

export function playerTake(player, item, count) {
  if (item === 'axe' || item === 'spear' || item === 'torch') return;
  player.items[item] = Math.max(0, (player.items[item] ?? 0) - count);
}

export function playerGive(player, item, count) {
  player.items[item] = (player.items[item] ?? 0) + count;
}

function startAction(player, kind, target, seconds) {
  player.action = { kind, target, t: 0, seconds };
}

function nearestWolf(wolves, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const w of wolves) {
    if (w.dead) continue;
    const d = (w.x - x) * (w.x - x) + (w.y - y) * (w.y - y);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best === null ? null : { wolf: best, dist: Math.sqrt(bestD) };
}

/**
 * Decide what the player's click means: a wolf close by is attacked, otherwise the
 * nearest gatherable node inside reach is worked, otherwise the player just walks.
 * Returns a toast message, or null.
 */
export function playerUseAt(player, island, wolves, wx, wy) {
  const foe = nearestWolf(wolves, player.x, player.y);
  if (foe && foe.dist < ATTACK_RANGE + 30) {
    startAction(player, 'attack', foe.wolf, ATTACK_SECONDS);
    return null;
  }
  const node = island.nearestNode(wx, wy, [NODE_TREE, NODE_ROCK, NODE_BUSH]);
  if (node) {
    const d = Math.hypot(node.x - player.x, node.y - player.y);
    if (d < GATHER_RANGE + 26) {
      if (node.kind === NODE_TREE) startAction(player, 'chop', node, CHOP_SECONDS / (player.tools.axe ? 2 : 1));
      else if (node.kind === NODE_ROCK) startAction(player, 'mine', node, MINE_SECONDS);
      else startAction(player, 'pick', node, PICK_SECONDS);
      return null;
    }
  }
  return null;
}

/** Move the player with collision against water and nodes; returns nothing. */
export function playerMove(player, island, dx, dy, dt) {
  const len = Math.hypot(dx, dy);
  player.moving = len > 0.01;
  if (!player.moving) return;
  const nx = (dx / len) * PLAYER_SPEED * dt;
  const ny = (dy / len) * PLAYER_SPEED * dt;
  player.facing = dx < -0.01 ? -1 : dx > 0.01 ? 1 : player.facing;
  const r = PLAYER_RADIUS;
  if (island.isWalkable(player.x + nx + Math.sign(nx) * r, player.y) && island.isWalkable(player.x + nx - Math.sign(nx) * r, player.y)) player.x += nx;
  if (island.isWalkable(player.x, player.y + ny + Math.sign(ny) * r) && island.isWalkable(player.x, player.y + ny - Math.sign(ny) * r)) player.y += ny;
  // Nodes are solid: push out of a node the player walked into.
  for (const n of island.nodes) {
    if (!n.alive) continue;
    const d = Math.hypot(n.x - player.x, n.y - player.y);
    const min = r + 13;
    if (d < min && d > 0.01) {
      player.x = n.x - ((n.x - player.x) / d) * min;
      player.y = n.y - ((n.y - player.y) / d) * min;
    }
  }
}

/**
 * Advance the player one tick: meters drain, the current action progresses, and the
 * action's payoff lands when it finishes. Returns a list of { text, kind } toasts.
 */
export function playerStep(player, island, wolves, weather, dt) {
  const toasts = [];
  if (player.dead) return toasts;
  player.hunger = Math.max(0, player.hunger - HUNGER_DRAIN_PER_SECOND * dt);
  if (weather.isNight) {
    const nearFire = island.nearestStructure(player.x, player.y, 'campfire');
    const warm = nearFire && Math.hypot(nearFire.x - player.x, nearFire.y - player.y) < FIRE_LIGHT_RADIUS && nearFire.lit;
    if (!warm) player.warmth = Math.max(0, player.warmth - WARMTH_DRAIN_NIGHT * dt);
    else player.warmth = Math.min(PLAYER_MAX_WARMTH, player.warmth + 12 * dt);
  } else {
    player.warmth = Math.min(PLAYER_MAX_WARMTH, player.warmth + 6 * dt);
  }
  if (weather.raining) player.warmth = Math.max(0, player.warmth - WARMTH_DRAIN_RAIN * dt);
  if (player.hunger <= 0) player.health -= STARVE_DAMAGE_PER_SECOND * dt;
  if (player.warmth <= 0) player.health -= FREEZE_DAMAGE_PER_SECOND * dt;
  if (player.health <= 0) {
    player.health = 0;
    player.dead = true;
    return toasts;
  }
  if (player.hurtFlash > 0) player.hurtFlash -= dt;
  if (player.swing > 0) player.swing = Math.max(0, player.swing - dt * 3);

  const a = player.action;
  if (!a) return toasts;
  a.t += dt;
  player.swing = 1;
  if (a.t < a.seconds) return toasts;
  player.action = null;
  // Every payoff carries its world position so the caller can float a "+2 Wood"
  // popup exactly where the work happened.
  if (a.kind === 'chop' && a.target.alive) {
    a.target.hp -= 1;
    a.target.flash = 0.18;
    const got = player.tools.axe ? 3 : 2;
    playerGive(player, 'wood', got);
    playerGive(player, 'fiber', 1);
    toasts.push({ text: `+${got} Wood`, kind: 'gather', x: a.target.x, y: a.target.y - 26 });
    if (a.target.hp <= 0) {
      a.target.alive = false;
      playerGive(player, 'wood', 3);
      toasts.push({ text: 'Tree felled! +3 Wood', kind: 'gather', x: a.target.x, y: a.target.y - 44 });
    }
  } else if (a.kind === 'mine' && a.target.alive) {
    a.target.hp -= 1;
    a.target.flash = 0.18;
    playerGive(player, 'stone', 2);
    toasts.push({ text: '+2 Stone', kind: 'gather', x: a.target.x, y: a.target.y - 24 });
    if (a.target.hp <= 0) {
      a.target.alive = false;
      playerGive(player, 'stone', 3);
      toasts.push({ text: 'Rock cracked! +3 Stone', kind: 'gather', x: a.target.x, y: a.target.y - 42 });
    }
  } else if (a.kind === 'pick' && a.target.alive) {
    a.target.hp -= 1;
    a.target.flash = 0.18;
    playerGive(player, 'berry', 3);
    toasts.push({ text: '+3 Berries', kind: 'gather', x: a.target.x, y: a.target.y - 22 });
    if (a.target.hp <= 0) a.target.alive = false;
  } else if (a.kind === 'attack' && !a.target.dead) {
    const dmg = player.tools.spear ? 18 : 10;
    a.target.hp -= dmg;
    a.target.flash = 0.16;
    const dx = a.target.x - player.x;
    const dy = a.target.y - player.y;
    const d = Math.hypot(dx, dy) || 1;
    a.target.kx = (dx / d) * 260;
    a.target.ky = (dy / d) * 260;
    toasts.push({ text: `-${dmg}`, kind: 'hit', x: a.target.x, y: a.target.y - 30 });
    if (a.target.hp <= 0) {
      a.target.dead = true;
      playerGive(player, 'meat', 2);
      toasts.push({ text: 'Wolf down! +2 Meat', kind: 'fight', x: a.target.x, y: a.target.y - 48 });
    }
  }
  return toasts;
}

export function playerEat(player, item) {
  if ((player.items[item] ?? 0) <= 0) return false;
  if (item === 'berry') {
    player.items.berry -= 1;
    player.hunger = Math.min(PLAYER_MAX_HUNGER, player.hunger + 18);
    player.health = Math.min(PLAYER_MAX_HEALTH, player.health + 3);
    return true;
  }
  if (item === 'cooked') {
    player.items.cooked -= 1;
    player.hunger = Math.min(PLAYER_MAX_HUNGER, player.hunger + 42);
    player.health = Math.min(PLAYER_MAX_HEALTH, player.health + 8);
    return true;
  }
  if (item === 'meat') {
    player.items.meat -= 1;
    player.hunger = Math.min(PLAYER_MAX_HUNGER, player.hunger + 10);
    player.health = Math.max(0, player.health - 4);
    return true;
  }
  return false;
}
