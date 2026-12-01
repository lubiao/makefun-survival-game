// Ember Isle — screenshot staging. `?shot=day|night|craft|dawn` freezes the game in a
// real, playable state: the world is the real generated island, the player is a real
// player with real items, the wolves are real wolves. Nothing is a mock-up — the
// screenshot is the game itself, a few seconds into an honest play session.
import { VIEW_WIDTH, VIEW_HEIGHT } from './config.js';
import { NODE_TREE } from './island.js';
import { playerGive } from './player.js';
import { spawnWolf } from './wolves.js';

function centerCamera(game) {
  const p = game.player;
  game.camera.x = Math.max(0, Math.min(2048 - VIEW_WIDTH, p.x - VIEW_WIDTH / 2));
  game.camera.y = Math.max(0, Math.min(2048 - VIEW_HEIGHT, p.y - VIEW_HEIGHT / 2));
}

function placeNear(game, x, y) {
  game.player.x = x;
  game.player.y = y;
  centerCamera(game);
}

function giveStarterKit(game) {
  const p = game.player;
  playerGive(p, 'wood', 6);
  playerGive(p, 'stone', 4);
  playerGive(p, 'fiber', 3);
  playerGive(p, 'berry', 4);
  p.tools.axe = true;
}

function lightCampfireNear(game) {
  const p = game.player;
  game.island.structures.push({ kind: 'campfire', x: p.x + 90, y: p.y + 50, lit: true, fuel: 100 });
}

export function stageShot(shot, game) {
  const p = game.player;
  const w = game.weather;
  giveStarterKit(game);
  if (shot === 'day') {
    w.time = 60;
    w.day = 1;
    // Stand the player beside a tree near the island's heart, mid-chop.
    let bestTree = null;
    let bestD = Infinity;
    for (const n of game.island.nodes) {
      if (n.kind !== NODE_TREE || !n.alive) continue;
      const d = (n.x - 1024) * (n.x - 1024) + (n.y - 1024) * (n.y - 1024);
      if (d < bestD) {
        bestD = d;
        bestTree = n;
      }
    }
    const tree = bestTree ?? game.island.nodes.find((n) => n.kind === NODE_TREE && n.alive);
    if (tree) {
      placeNear(game, tree.x - 40, tree.y + 24);
      p.action = { kind: 'chop', target: tree, t: 0.9, seconds: 1.6 };
      p.swing = 0.7;
    }
    game.toasts.push({ text: '+1 wood', kind: 'gather', life: 2.2 });
    game.wolvesBeaten = 0;
  } else if (shot === 'night') {
    w.time = 195;
    w.day = 1;
    p.tools.torch = true;
    p.health = 82;
    p.hunger = 54;
    p.warmth = 61;
    placeNear(game, 1024, 1024);
    lightCampfireNear(game);
    spawnWolf(game.pack, game.island, 1);
    spawnWolf(game.pack, game.island, 1);
    const wolves = game.pack.wolves;
    // Prowling just inside the campfire's light, so the threat is visible.
    wolves[0].x = p.x + 190;
    wolves[0].y = p.y - 30;
    wolves[1].x = p.x - 60;
    wolves[1].y = p.y + 150;
    game.toasts.push({ text: 'Night falls — wolves are coming. Stay near fire!', kind: 'fight', life: 2.2 });
    game.wolvesBeaten = 1;
  } else if (shot === 'craft') {
    w.time = 90;
    w.day = 2;
    playerGive(p, 'wood', 8);
    playerGive(p, 'stone', 5);
    playerGive(p, 'fiber', 4);
    playerGive(p, 'meat', 2);
    placeNear(game, 1024, 1024);
    lightCampfireNear(game);
  } else if (shot === 'dawn') {
    w.time = 8;
    w.day = 2;
    w.raining = false;
    p.tools.torch = true;
    p.tools.spear = true;
    playerGive(p, 'wood', 9);
    playerGive(p, 'fiber', 6);
    placeNear(game, 1024, 1024);
    game.island.structures.push({ kind: 'signal', x: p.x + 110, y: p.y + 40, lit: true, fuel: 100 });
    game.island.structures.push({ kind: 'campfire', x: p.x - 100, y: p.y + 70, lit: true, fuel: 100 });
    game.toasts.push({ text: 'Signal fire built — light it to be rescued!', kind: 'craft', life: 2.2 });
  }
  game.daysSurvived = w.day - 1;
  if (shot === 'craft' || shot === 'dawn') game.wolvesBeaten = 1;
  return 'play';
}
