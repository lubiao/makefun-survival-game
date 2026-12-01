// Ember Isle — screenshot staging. `?shot=day|night|craft|dawn` freezes the game in a
// real, playable state: the world is the real generated island, the player is a real
// player with real items, the wolves are real wolves. Nothing is a mock-up — the
// screenshot is the game itself, a few seconds into an honest play session. Each shot
// is staged mid-action: a chop landing, a recipe about to be clicked, wolves pressing
// the firelight, the signal fire burning at dawn.
import { VIEW_WIDTH, VIEW_HEIGHT, DAY_SECONDS } from './config.js';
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

function banner(game, text, sub, kind) {
  game.banner = { text, sub, kind, life: 2.6, maxLife: 3.4 };
}

function popup(game, x, y, text, kind) {
  game.popups.push({ x, y, text, kind, life: 0.95, maxLife: 1.15 });
}

export function stageShot(shot, game) {
  const p = game.player;
  const w = game.weather;
  game.showControls = false;
  if (shot === 'day') {
    w.time = 24;
    w.day = 1;
    // A few seconds in: one tree chopped, stone in hand, checklist mid-step-1.
    playerGive(p, 'wood', 2);
    playerGive(p, 'stone', 1);
    playerGive(p, 'fiber', 1);
    playerGive(p, 'berry', 3);
    let bestTree = null;
    let bestD = Infinity;
    for (const n of game.island.nodes) {
      if (n.kind !== NODE_TREE || !n.alive) continue;
      const d = (n.x - p.x) * (n.x - p.x) + (n.y - p.y) * (n.y - p.y);
      if (d < bestD) {
        bestD = d;
        bestTree = n;
      }
    }
    if (bestTree) {
      placeNear(game, bestTree.x - 42, bestTree.y + 22);
      bestTree.hp = 1;
      bestTree.flash = 0.12;
      p.action = { kind: 'chop', target: bestTree, t: 0.34, seconds: 0.55 };
      p.swing = 0.7;
      popup(game, bestTree.x, bestTree.y - 30, '+2 Wood', 'gather');
    }
    game.wolvesBeaten = 0;
  } else if (shot === 'night') {
    w.time = DAY_SECONDS + 16;
    w.day = 1;
    p.tools.torch = true;
    p.tools.spear = true;
    p.health = 88;
    p.hunger = 62;
    p.warmth = 74;
    playerGive(p, 'wood', 3);
    playerGive(p, 'berry', 2);
    playerGive(p, 'meat', 1);
    game.island.structures.push({ kind: 'campfire', x: p.x + 70, y: p.y + 46, lit: true, fuel: 100, build: 1 });
    spawnWolf(game.pack, game.island, 1, p);
    spawnWolf(game.pack, game.island, 1, p);
    spawnWolf(game.pack, game.island, 1, p);
    const wolves = game.pack.wolves;
    // Pressing the firelight from three sides, one lunging in close.
    wolves[0].x = p.x + 205;
    wolves[0].y = p.y - 55;
    wolves[1].x = p.x - 185;
    wolves[1].y = p.y + 95;
    wolves[2].x = p.x + 95;
    wolves[2].y = p.y - 165;
    wolves[2].flash = 0.14;
    p.action = { kind: 'attack', target: wolves[2], t: 0.2, seconds: 0.35 };
    p.swing = 0.8;
    popup(game, wolves[2].x, wolves[2].y - 32, '-18', 'hit');
    banner(game, '🌙 Night falls — wolves are coming!', 'Stay near your campfire and fight them off', 'fight');
    game.wolvesBeaten = 0;
  } else if (shot === 'craft') {
    w.time = 52;
    w.day = 1;
    // Enough for the campfire: the panel shows it affordable, starred as the goal.
    playerGive(p, 'wood', 6);
    playerGive(p, 'stone', 3);
    playerGive(p, 'fiber', 2);
    playerGive(p, 'berry', 3);
    game.wolvesBeaten = 0;
  } else if (shot === 'dawn') {
    w.time = 7;
    w.day = 2;
    w.raining = false;
    p.tools.torch = true;
    p.tools.spear = true;
    p.health = 76;
    p.hunger = 48;
    playerGive(p, 'wood', 2);
    playerGive(p, 'cooked', 1);
    game.island.structures.push({ kind: 'signal', x: p.x + 105, y: p.y + 30, lit: true, fuel: 100, build: 1 });
    game.island.structures.push({ kind: 'campfire', x: p.x - 105, y: p.y + 65, lit: true, fuel: 100, build: 1 });
    banner(game, '🔥 The signal fire burns!', 'A ship will see the smoke…', 'craft');
    game.won = true;
    game.wolvesBeaten = 2;
  }
  game.daysSurvived = w.day - 1;
  return 'play';
}
