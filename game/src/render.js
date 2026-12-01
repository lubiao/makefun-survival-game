// Ember Isle — everything the eye sees. One canvas, drawn in layers: the island, the
// things on it, the night light, the weather, then the HUD. All art is drawn code;
// the game ships no image files. The HUD always answers three questions: how am I
// doing (meters), what do I do next (the objective checklist), and how long until
// dark (the day timer).
import {
  TILE, WORLD_PX, VIEW_WIDTH, VIEW_HEIGHT, COLORS,
  FIRE_LIGHT_RADIUS, TORCH_LIGHT_RADIUS, PLAYER_LIGHT_RADIUS,
} from './config.js';
import { NODE_TREE, NODE_ROCK, NODE_BUSH, TILE_WATER_DEEP, TILE_WATER, TILE_SAND, TILE_GRASS, TILE_FOREST } from './island.js';
import { ITEM_INFO, TOOL_INFO, RECIPES, recipeAffordable } from './crafting.js';
import { clockText, weatherIsNight, secondsToPhaseChange, phaseProgress } from './weather.js';

const lightCanvas = document.createElement('canvas');
lightCanvas.width = VIEW_WIDTH;
lightCanvas.height = VIEW_HEIGHT;

function shadeColor(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function tileColor(tile, shade) {
  const base = tile === TILE_WATER_DEEP ? COLORS.waterDeep
    : tile === TILE_WATER ? COLORS.water
    : tile === TILE_SAND ? COLORS.sand
    : tile === TILE_FOREST ? COLORS.forestFloor
    : COLORS.grass;
  return shadeColor(base, 1 + shade);
}

/** The four-step road to rescue, derived live from the game state. */
function objectives(game) {
  const p = game.player;
  const hasFire = game.island.structures.some((s) => s.kind === 'campfire');
  const signal = game.island.structures.find((s) => s.kind === 'signal');
  const gatherDone = hasFire || (p.items.wood >= 4 && p.items.stone >= 2);
  return [
    {
      label: 'Gather wood & stone',
      detail: gatherDone ? 'Done' : `Wood ${Math.min(p.items.wood, 4)}/4 · Stone ${Math.min(p.items.stone, 2)}/2`,
      done: gatherDone,
    },
    {
      label: 'Craft a campfire (C)',
      detail: hasFire ? 'Lit — wolves keep back' : 'Costs 4 wood + 2 stone',
      done: hasFire,
    },
    {
      label: 'Survive the night wolves',
      detail: game.daysSurvived >= 1 ? 'Night survived!' : 'Fight by the firelight',
      done: game.daysSurvived >= 1,
    },
    {
      label: 'Build & light the signal fire',
      detail: signal
        ? (signal.lit ? 'Burning — rescue coming!' : `Raising… ${Math.round(signal.build * 100)}% (E to stoke)`)
        : `Wood ${Math.min(p.items.wood, 8)}/8 · Fiber ${Math.min(p.items.fiber, 4)}/4`,
      done: game.won,
    },
  ];
}

function activeObjectiveIndex(game) {
  const list = objectives(game);
  const i = list.findIndex((o) => !o.done);
  return i === -1 ? list.length - 1 : i;
}

export function drawWorld(ctx, game) {
  const { island, camera, time } = game;
  const x0 = Math.max(0, Math.floor(camera.x / TILE));
  const y0 = Math.max(0, Math.floor(camera.y / TILE));
  const x1 = Math.min(63, Math.ceil((camera.x + VIEW_WIDTH) / TILE));
  const y1 = Math.min(63, Math.ceil((camera.y + VIEW_HEIGHT) / TILE));
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      const t = island.tiles[ty * 64 + tx];
      const sx = tx * TILE - camera.x;
      const sy = ty * TILE - camera.y;
      if (t === TILE_WATER || t === TILE_WATER_DEEP) {
        const wave = Math.sin(time * 1.4 + tx * 0.7 + ty * 0.5) * 0.05;
        ctx.fillStyle = shadeColor(t === TILE_WATER ? COLORS.water : COLORS.waterDeep, 1 + wave);
      } else {
        ctx.fillStyle = tileColor(t, island.shade[ty * 64 + tx]);
      }
      ctx.fillRect(sx, sy, TILE + 1, TILE + 1);
      if (t === TILE_GRASS || t === TILE_FOREST) {
        ctx.fillStyle = 'rgba(0,0,0,0.08)';
        ctx.fillRect(sx + 8, sy + 20, 5, 3);
        ctx.fillRect(sx + 20, sy + 10, 5, 3);
      }
    }
  }
  // The freshwater pond.
  const p = island.pond;
  ctx.fillStyle = COLORS.waterShallow;
  ctx.beginPath();
  ctx.ellipse(p.x - camera.x, p.y - camera.y, p.r, p.r * 0.75, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(p.x - camera.x, p.y - camera.y, p.r - 6, (p.r - 6) * 0.75, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawNode(ctx, game, n) {
  const jitter = n.flash > 0 ? Math.sin(game.time * 70 + n.x) * 2 : 0;
  const sx = n.x - game.camera.x + jitter;
  const sy = n.y - game.camera.y;
  if (sx < -60 || sy < -60 || sx > VIEW_WIDTH + 60 || sy > VIEW_HEIGHT + 60) return;
  if (!n.alive) return;
  if (n.kind === NODE_TREE) {
    const sway = Math.sin(game.time * 1.2 + n.sway) * 3;
    ctx.fillStyle = COLORS.treeTrunk;
    ctx.fillRect(sx - 3, sy - 6, 6, 20);
    ctx.fillStyle = n.flash > 0 ? '#7ec850' : COLORS.treeLeaf;
    ctx.beginPath();
    ctx.arc(sx + sway, sy - 16, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.treeLeafLight;
    ctx.beginPath();
    ctx.arc(sx + sway - 5, sy - 21, 10, 0, Math.PI * 2);
    ctx.fill();
  } else if (n.kind === NODE_ROCK) {
    ctx.fillStyle = COLORS.rockDark;
    ctx.beginPath();
    ctx.moveTo(sx - 15, sy + 8);
    ctx.lineTo(sx - 9, sy - 12);
    ctx.lineTo(sx + 6, sy - 14);
    ctx.lineTo(sx + 15, sy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = n.flash > 0 ? '#c9ced6' : COLORS.rock;
    ctx.beginPath();
    ctx.moveTo(sx - 9, sy - 10);
    ctx.lineTo(sx - 3, sy - 16);
    ctx.lineTo(sx + 8, sy - 6);
    ctx.lineTo(sx - 2, sy + 2);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = COLORS.berryBush;
    ctx.beginPath();
    ctx.arc(sx - 8, sy, 11, 0, Math.PI * 2);
    ctx.arc(sx + 8, sy - 2, 11, 0, Math.PI * 2);
    ctx.arc(sx, sy - 9, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.berry;
    for (let i = 0; i < n.hp; i += 1) {
      ctx.beginPath();
      ctx.arc(sx - 10 + i * 10, sy - 4 + (i % 2) * 6, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (n.hp < n.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(sx - 12, sy - 38, 24, 4);
    ctx.fillStyle = '#ffd94d';
    ctx.fillRect(sx - 12, sy - 38, 24 * (n.hp / n.maxHp), 4);
  }
}

/** A pulsing ring over the nearest gatherable node while step 1 is the goal. */
function drawGatherMarker(ctx, game) {
  if (game.screen !== 'play' || activeObjectiveIndex(game) !== 0) return;
  const p = game.player;
  const node = game.island.nearestNode(p.x, p.y, [NODE_TREE, NODE_ROCK]);
  if (!node) return;
  const sx = node.x - game.camera.x;
  const sy = node.y - game.camera.y;
  const pulse = 22 + Math.sin(game.time * 5) * 5;
  ctx.strokeStyle = 'rgba(255, 217, 77, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(sx, sy - 8, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText(node.kind === NODE_TREE ? '👆 Click to chop' : '👆 Click to mine', sx, sy - pulse - 14);
}

function drawFireGlow(ctx, game, s) {
  const sx = s.x - game.camera.x;
  const sy = s.y - game.camera.y;
  const r = s.kind === 'signal' ? 310 : FIRE_LIGHT_RADIUS;
  const flick = 1 + Math.sin(game.time * 7 + s.x * 0.1) * 0.06;
  const g = ctx.createRadialGradient(sx, sy - 8, 0, sx, sy - 8, r * flick);
  g.addColorStop(0, 'rgba(255, 170, 60, 0.30)');
  g.addColorStop(0.55, 'rgba(255, 140, 40, 0.12)');
  g.addColorStop(1, 'rgba(255, 140, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy - 8, r * flick, 0, Math.PI * 2);
  ctx.fill();
  if (weatherIsNight(game.weather)) {
    // The safe-zone edge, readable at a glance in the dark.
    ctx.strokeStyle = 'rgba(255, 190, 90, 0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.arc(sx, sy - 8, r * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawStructure(ctx, game, s) {
  const sx = s.x - game.camera.x;
  const sy = s.y - game.camera.y;
  if (s.lit && (s.kind === 'campfire' || s.kind === 'signal')) drawFireGlow(ctx, game, s);
  if (s.kind === 'campfire') {
    ctx.fillStyle = COLORS.rockDark;
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * 16, sy + Math.sin(a) * 12, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy + 6);
    ctx.lineTo(sx + 12, sy - 6);
    ctx.moveTo(sx + 12, sy + 6);
    ctx.lineTo(sx - 12, sy - 6);
    ctx.stroke();
    if (s.lit) {
      const flick = 1 + Math.sin(game.time * 9 + s.x) * 0.15;
      ctx.fillStyle = COLORS.fire;
      ctx.beginPath();
      ctx.moveTo(sx, sy - 26 * flick);
      ctx.quadraticCurveTo(sx + 12, sy - 6, sx, sy + 4);
      ctx.quadraticCurveTo(sx - 12, sy - 6, sx, sy - 26 * flick);
      ctx.fill();
      ctx.fillStyle = COLORS.fireCore;
      ctx.beginPath();
      ctx.arc(sx, sy - 6, 6 * flick, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (s.kind === 'shelter') {
    ctx.fillStyle = '#8a6b45';
    ctx.beginPath();
    ctx.moveTo(sx - 26, sy + 12);
    ctx.lineTo(sx, sy - 22);
    ctx.lineTo(sx + 26, sy + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4526';
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy + 12);
    ctx.lineTo(sx, sy - 8);
    ctx.lineTo(sx + 8, sy + 12);
    ctx.closePath();
    ctx.fill();
  } else if (s.kind === 'signal') {
    const rise = s.build ?? 1;
    const h = 14 + rise * 34;
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(sx - 4, sy + 10 - h, 8, h);
    ctx.fillStyle = COLORS.treeLeaf;
    ctx.beginPath();
    ctx.arc(sx, sy + 8 - h, 8 + rise * 9, 0, Math.PI * 2);
    ctx.fill();
    if (s.lit) {
      const flick = 1 + Math.sin(game.time * 8) * 0.2;
      ctx.fillStyle = COLORS.fire;
      ctx.beginPath();
      ctx.arc(sx, sy - 42, 17 * flick, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS.fireCore;
      ctx.beginPath();
      ctx.arc(sx, sy - 42, 8 * flick, 0, Math.PI * 2);
      ctx.fill();
      // A smoke column a ship could spot: rising, widening puffs.
      for (let i = 0; i < 6; i += 1) {
        const t = ((game.time * 0.35 + i / 6) % 1);
        ctx.fillStyle = `rgba(225,225,225,${0.5 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(sx + Math.sin(t * 5 + i) * 7, sy - 56 - t * 120, 7 + t * 15, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Build progress: the pyre grows, and the bar says how far along it is.
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(sx - 34, sy - 66, 68, 9);
      ctx.fillStyle = '#ff9a2e';
      ctx.fillRect(sx - 32, sy - 64, 64 * rise, 5);
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(`Raising signal fire ${Math.round(rise * 100)}%`, sx, sy - 72);
    }
  }
}

function drawWolf(ctx, game, w) {
  const sx = w.x - game.camera.x;
  const sy = w.y - game.camera.y;
  const bob = Math.sin(w.phase) * 2;
  const dir = game.player.x >= w.x ? 1 : -1;
  const body = w.flash > 0 ? '#ffc4ba' : '#a39a8c';
  // Tail.
  ctx.strokeStyle = COLORS.wolfDark;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sx - dir * 16, sy - 2 + bob);
  ctx.quadraticCurveTo(sx - dir * 26, sy - 8 + bob, sx - dir * 24, sy - 14 + bob);
  ctx.stroke();
  // Legs.
  ctx.fillStyle = COLORS.wolfDark;
  ctx.fillRect(sx - 12, sy + 4 + bob, 4, 8);
  ctx.fillRect(sx - 3, sy + 4 + bob, 4, 8);
  ctx.fillRect(sx + 6, sy + 4 + bob, 4, 8);
  ctx.fillRect(sx + 12, sy + 4 + bob, 4, 8);
  // Body, outlined so it reads against grass and rock alike.
  ctx.fillStyle = body;
  ctx.strokeStyle = COLORS.wolfDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(sx, sy + bob, 19, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Head: a snout pointing at the player, with two ears.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 14, sy - 8 + bob);
  ctx.lineTo(sx + dir * 28, sy - 4 + bob);
  ctx.lineTo(sx + dir * 14, sy + 2 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.wolfDark;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 12, sy - 10 + bob);
  ctx.lineTo(sx + dir * 16, sy - 20 + bob);
  ctx.lineTo(sx + dir * 20, sy - 10 + bob);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(sx + dir * 20, sy - 9 + bob);
  ctx.lineTo(sx + dir * 24, sy - 18 + bob);
  ctx.lineTo(sx + dir * 27, sy - 8 + bob);
  ctx.closePath();
  ctx.fill();
  // Glowing red eyes — the night threat, visible from across the clearing.
  ctx.fillStyle = '#ff5340';
  ctx.beginPath();
  ctx.arc(sx + dir * 18, sy - 6 + bob, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffb3a7';
  ctx.beginPath();
  ctx.arc(sx + dir * 18, sy - 6 + bob, 1.3, 0, Math.PI * 2);
  ctx.fill();
  if (w.hp < w.maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(sx - 14, sy - 28, 28, 4);
    ctx.fillStyle = '#ff5340';
    ctx.fillRect(sx - 14, sy - 28, 28 * (w.hp / w.maxHp), 4);
  }
}

function drawPlayer(ctx, game) {
  const p = game.player;
  const sx = p.x - game.camera.x;
  const sy = p.y - game.camera.y;
  const walk = p.moving ? Math.sin(game.time * 12) * 3 : 0;
  const swing = p.swing > 0 ? Math.sin(p.swing * Math.PI) * -14 : 0;
  if (p.hurtFlash > 0) {
    ctx.fillStyle = 'rgba(255,40,30,0.25)';
    ctx.beginPath();
    ctx.arc(sx, sy, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(sx, sy + 12, 12, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.fillStyle = COLORS.playerPants;
  ctx.fillRect(sx - 7, sy + 2 + Math.max(0, walk), 5, 10);
  ctx.fillRect(sx + 2, sy + 2 + Math.max(0, -walk), 5, 10);
  // Body.
  ctx.fillStyle = COLORS.playerShirt;
  ctx.fillRect(sx - 8, sy - 8, 16, 12);
  // Arm + tool, swings when acting.
  ctx.strokeStyle = '#8a6b45';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(sx + p.facing * 8, sy - 4);
  ctx.lineTo(sx + p.facing * (16 + swing), sy - 12 + swing);
  ctx.stroke();
  if (p.tools.axe) {
    ctx.fillStyle = '#9aa0a8';
    ctx.fillRect(sx + p.facing * (14 + swing) - 4, sy - 18 + swing, 9, 6);
  }
  // Head.
  ctx.fillStyle = COLORS.playerSkin;
  ctx.beginPath();
  ctx.arc(sx, sy - 14, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a3220';
  ctx.beginPath();
  ctx.arc(sx, sy - 17, 8, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  ctx.arc(sx + p.facing * 3, sy - 14, 1.4, 0, Math.PI * 2);
  ctx.fill();
  // Action progress ring: gathering and fighting visibly complete.
  if (p.action) {
    const frac = Math.min(1, p.action.t / p.action.seconds);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy - 32, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(sx, sy - 32, 9, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.stroke();
  }
}

function drawParticles(ctx, game) {
  for (const pt of game.particles) {
    const sx = pt.x - game.camera.x;
    const sy = pt.y - game.camera.y;
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    ctx.fillStyle = pt.color;
    ctx.fillRect(sx - pt.size / 2, sy - pt.size / 2, pt.size, pt.size);
  }
  ctx.globalAlpha = 1;
}

const POPUP_COLORS = {
  gather: '#ffe9a8',
  hit: '#ffb3a7',
  fight: '#ffd94d',
  hurt: '#ff6b5e',
  craft: '#a8e6a1',
  info: '#f2ead8',
};

function drawPopups(ctx, game) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px sans-serif';
  for (const pp of game.popups) {
    const sx = pp.x - game.camera.x;
    const sy = pp.y - game.camera.y;
    ctx.globalAlpha = Math.max(0, Math.min(1, pp.life / (pp.maxLife * 0.55)));
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(pp.text, sx, sy);
    ctx.fillStyle = POPUP_COLORS[pp.kind] ?? POPUP_COLORS.info;
    ctx.fillText(pp.text, sx, sy);
  }
  ctx.globalAlpha = 1;
}

function drawLighting(ctx, game) {
  const lctx = lightCanvas.getContext('2d');
  const night = weatherIsNight(game.weather);
  const dark = night ? 0.62 : 0.12;
  lctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  lctx.fillStyle = `rgba(6, 10, 26, ${dark})`;
  lctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (game.weather.raining) {
    lctx.fillStyle = 'rgba(6, 10, 26, 0.1)';
    lctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
  lctx.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r, strength) => {
    const g = lctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lctx.fillStyle = g;
    lctx.beginPath();
    lctx.arc(x, y, r, 0, Math.PI * 2);
    lctx.fill();
  };
  const p = game.player;
  hole(p.x - game.camera.x, p.y - game.camera.y, PLAYER_LIGHT_RADIUS, 0.75);
  if (p.tools.torch) hole(p.x - game.camera.x, p.y - game.camera.y, TORCH_LIGHT_RADIUS, 0.85);
  for (const s of game.island.structures) {
    if (s.lit) {
      const r = s.kind === 'signal' ? 310 : FIRE_LIGHT_RADIUS;
      hole(s.x - game.camera.x, s.y - game.camera.y, r, 0.95);
    }
  }
  lctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(lightCanvas, 0, 0);
}

function drawWeatherFx(ctx, game) {
  const w = game.weather;
  if (w.raining) {
    ctx.strokeStyle = 'rgba(180, 200, 220, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 90; i += 1) {
      const x = ((i * 173 + game.time * 700) % (VIEW_WIDTH + 40)) - 20;
      const y = ((i * 311 + game.time * 900) % (VIEW_HEIGHT + 40)) - 20;
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 16);
    }
    ctx.stroke();
  }
  for (const c of w.clouds) {
    const sx = c.x - game.camera.x;
    const sy = c.y - game.camera.y;
    if (sx < -c.r || sy < -c.r || sx > VIEW_WIDTH + c.r || sy > VIEW_HEIGHT + c.r) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, c.r, c.r * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bar(ctx, x, y, w, h, frac, fill, label) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fillRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, frac)), h - 4);
  ctx.fillStyle = '#f2ead8';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 6, y + h / 2 + 0.5);
}

function mmss(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function drawHUD(ctx, game) {
  const p = game.player;
  const w = game.weather;
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(12, 12, 250, 92);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  bar(ctx, 22, 22, 230, 18, p.health / 100, '#e5484d', `❤ ${Math.ceil(p.health)}`);
  bar(ctx, 22, 46, 230, 18, p.hunger / 100, '#f5a623', `🍖 ${Math.ceil(p.hunger)}`);
  bar(ctx, 22, 70, 230, 18, p.warmth / 100, '#4da3ff', `🔥 ${Math.ceil(p.warmth)}`);

  // Day clock + phase timer, top centre: how long until dark (or dawn) is
  // readable from the first frame.
  const night = weatherIsNight(w);
  const clock = clockText(w);
  const timerLabel = night ? `☀️ Dawn in ${mmss(secondsToPhaseChange(w))}` : `🌙 Night in ${mmss(secondsToPhaseChange(w))}`;
  ctx.fillStyle = COLORS.hudBack;
  ctx.font = 'bold 17px sans-serif';
  const cw = Math.max(ctx.measureText(clock).width, ctx.measureText(timerLabel).width) + 34;
  ctx.fillRect(VIEW_WIDTH / 2 - cw / 2, 12, cw, 74);
  ctx.fillStyle = COLORS.hudText;
  ctx.textAlign = 'center';
  ctx.fillText(clock, VIEW_WIDTH / 2, 35);
  ctx.font = 'bold 14px sans-serif';
  ctx.fillStyle = night ? '#a8c8ff' : '#ffd94d';
  ctx.fillText(timerLabel, VIEW_WIDTH / 2, 56);
  const bw = cw - 20;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(VIEW_WIDTH / 2 - bw / 2, 64, bw, 9);
  ctx.fillStyle = night ? '#5b7fd4' : '#f5a623';
  ctx.fillRect(VIEW_WIDTH / 2 - bw / 2 + 1, 65, (bw - 2) * phaseProgress(w), 7);

  // Objective checklist, top right: the whole road to rescue, always on screen.
  const list = objectives(game);
  const active = activeObjectiveIndex(game);
  const panelW = 332;
  const panelH = 44 + list.length * 40;
  const px = VIEW_WIDTH - panelW - 12;
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(px, 12, panelW, panelH);
  ctx.strokeStyle = 'rgba(255, 207, 92, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 0.5, 12.5, panelW - 1, panelH - 1);
  ctx.fillStyle = COLORS.hudAccent;
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('🎯 Survive the isle — get rescued', px + 12, 34);
  list.forEach((o, i) => {
    const y = 52 + i * 40;
    const isActive = i === active && !o.done;
    if (isActive) {
      ctx.fillStyle = 'rgba(255, 207, 92, 0.16)';
      ctx.fillRect(px + 6, y - 16, panelW - 12, 36);
    }
    ctx.font = '15px sans-serif';
    ctx.fillStyle = o.done ? '#8fd18a' : isActive ? '#ffd94d' : '#cfc6ae';
    ctx.fillText(o.done ? '✅' : isActive ? '▶️' : '⬜', px + 12, y);
    ctx.font = isActive ? 'bold 14px sans-serif' : '14px sans-serif';
    ctx.fillStyle = o.done ? '#9db89a' : COLORS.hudText;
    ctx.fillText(`${i + 1}. ${o.label}`, px + 38, y);
    ctx.font = '12px sans-serif';
    ctx.fillStyle = isActive ? '#ffe9a8' : '#a99f83';
    ctx.fillText(o.detail, px + 38, y + 16);
  });
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#cfc6ae';
  ctx.fillText(`Nights survived: ${game.daysSurvived}   Wolves beaten: ${game.wolvesBeaten}`, px + 12, 52 + list.length * 40);

  // Inventory hotbar, bottom centre.
  const SHORT_NAME = { meat: 'Meat', cooked: 'Cooked' };
  const slots = [
    ...Object.entries(p.items).map(([id, count]) => ({ id, count, icon: ITEM_INFO[id].icon, name: SHORT_NAME[id] ?? ITEM_INFO[id].name })),
    ...Object.entries(p.tools).filter(([, has]) => has).map(([id]) => ({ id, count: 1, icon: TOOL_INFO[id].icon, name: TOOL_INFO[id].name, tool: true })),
  ];
  const slotW = 54;
  const totalW = slots.length * slotW;
  const bx = (VIEW_WIDTH - totalW) / 2;
  const by = VIEW_HEIGHT - 72;
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(bx - 8, by - 8, totalW + 16, 70);
  slots.forEach((s, i) => {
    const x = bx + i * slotW;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, by, 48, 48);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.strokeRect(x + 0.5, by + 0.5, 48, 48);
    ctx.font = '22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(s.icon, x + 24, by + 28);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = COLORS.hudText;
    ctx.fillText(s.count > 1 ? `x${s.count}` : '', x + 24, by + 44);
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#cfc6ae';
    ctx.fillText(s.name, x + 24, by + 62);
  });

  // Persistent controls line, bottom left.
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(12, VIEW_HEIGHT - 66, 316, 54);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD move · Click gather / fight · E interact', 22, VIEW_HEIGHT - 46);
  ctx.fillText('C craft · 1–3 eat · H help · M mute', 22, VIEW_HEIGHT - 26);

  // Toasts (small, above the hotbar).
  ctx.textAlign = 'center';
  game.toasts.forEach((t, i) => {
    ctx.globalAlpha = Math.max(0, t.life / 2.2);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = t.kind === 'fight' ? '#ffb3a7' : '#ffe9a8';
    ctx.fillText(t.text, VIEW_WIDTH / 2, VIEW_HEIGHT - 120 - i * 24);
  });
  ctx.globalAlpha = 1;

  // Hurt vignette: damage reads even in peripheral vision.
  if (p.hurtFlash > 0) {
    ctx.fillStyle = `rgba(255, 30, 20, ${0.16 * Math.min(1, p.hurtFlash * 2)})`;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }
}

function drawBanner(ctx, game) {
  const b = game.banner;
  if (!b) return;
  const fadeIn = Math.min(1, (b.maxLife - b.life) / 0.25);
  const fadeOut = Math.min(1, b.life / 0.6);
  const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px sans-serif';
  const tw = Math.max(ctx.measureText(b.text).width, 320) + 56;
  ctx.fillStyle = 'rgba(8, 12, 10, 0.72)';
  ctx.fillRect(VIEW_WIDTH / 2 - tw / 2, 126, tw, b.sub ? 84 : 58);
  ctx.strokeStyle = b.kind === 'fight' ? 'rgba(255, 120, 100, 0.8)' : 'rgba(255, 207, 92, 0.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(VIEW_WIDTH / 2 - tw / 2 + 1, 127, tw - 2, (b.sub ? 84 : 58) - 2);
  ctx.fillStyle = b.kind === 'fight' ? '#ffb3a7' : '#ffe9a8';
  ctx.fillText(b.text, VIEW_WIDTH / 2, 164);
  if (b.sub) {
    ctx.font = '16px sans-serif';
    ctx.fillStyle = COLORS.hudText;
    ctx.fillText(b.sub, VIEW_WIDTH / 2, 190);
  }
  ctx.globalAlpha = 1;
}

function drawControlsOverlay(ctx, game) {
  if (!game.showControls || game.screen !== 'play') return;
  const w = 640;
  const x = (VIEW_WIDTH - w) / 2;
  const y = VIEW_HEIGHT - 196;
  ctx.fillStyle = 'rgba(10, 14, 10, 0.88)';
  ctx.fillRect(x, y, w, 86);
  ctx.strokeStyle = COLORS.hudAccent;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, 84);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.hudAccent;
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('🎮 How to play', VIEW_WIDTH / 2, y + 28);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '15px sans-serif';
  ctx.fillText('WASD / Arrows — move      Click — gather & fight      C — craft', VIEW_WIDTH / 2, y + 54);
  ctx.fillText('E — interact / stoke fire      1–3 — eat      H — help', VIEW_WIDTH / 2, y + 76);
}

function drawCraftPanel(ctx, game) {
  const p = game.player;
  const nearFire = !!game.island.nearestStructure(p.x, p.y, 'campfire');
  const active = activeObjectiveIndex(game);
  const goalRecipeId = active === 1 ? 'campfire' : active === 3 ? 'signal' : null;
  const panelW = 460;
  const panelH = 66 + RECIPES.length * 46;
  const px = (VIEW_WIDTH - panelW) / 2;
  const py = (VIEW_HEIGHT - panelH) / 2;
  ctx.fillStyle = 'rgba(10, 14, 10, 0.94)';
  ctx.fillRect(px, py, panelW, panelH);
  ctx.strokeStyle = COLORS.hudAccent;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, panelW - 2, panelH - 2);
  ctx.fillStyle = COLORS.hudAccent;
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Craft — click a recipe', px + 18, py + 30);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '13px sans-serif';
  ctx.fillText('C closes · Cook Meat needs a lit campfire nearby', px + 18, py + 52);
  game.craftRects = [];
  RECIPES.forEach((r, i) => {
    const y = py + 62 + i * 46;
    const ok = recipeAffordable(p, r, nearFire);
    const isGoal = r.id === goalRecipeId;
    ctx.fillStyle = ok ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(px + 12, y, panelW - 24, 40);
    if (isGoal) {
      ctx.strokeStyle = `rgba(255, 217, 77, ${0.65 + Math.sin(game.time * 5) * 0.35})`;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(px + 12.5, y + 0.5, panelW - 25, 39);
    }
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(r.icon, px + 22, y + 28);
    ctx.fillStyle = ok ? COLORS.hudText : '#8a8272';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(isGoal ? `${r.name}  ★ next goal` : r.name, px + 56, y + 19);
    ctx.font = '12px sans-serif';
    ctx.fillText(r.desc, px + 56, y + 35);
    const cost = Object.entries(r.cost).map(([id, n]) => `${ITEM_INFO[id].icon}${n}`).join(' ');
    ctx.textAlign = 'right';
    ctx.font = '13px sans-serif';
    ctx.fillText(cost, px + panelW - 22, y + 27);
    ctx.textAlign = 'left';
    game.craftRects.push({ x: px + 12, y, w: panelW - 24, h: 40, recipe: r, ok });
  });
}

function drawCentered(ctx, lines, y0) {
  ctx.textAlign = 'center';
  lines.forEach((line, i) => {
    ctx.font = line.font;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, VIEW_WIDTH / 2, y0 + i * line.gap);
  });
}

function drawWorldLayers(ctx, game) {
  drawWorld(ctx, game);
  for (const n of game.island.nodes) drawNode(ctx, game, n);
  drawGatherMarker(ctx, game);
  for (const s of game.island.structures) drawStructure(ctx, game, s);
  for (const w of game.pack.wolves) if (!w.dead) drawWolf(ctx, game, w);
  drawParticles(ctx, game);
  drawPlayer(ctx, game);
  drawLighting(ctx, game);
  drawWeatherFx(ctx, game);
  drawPopups(ctx, game);
}

export function render(ctx, game) {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = '#0e1a24';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (game.screen === 'title') {
    drawTitle(ctx, game);
    return;
  }
  // Screen shake: offset the world, never the HUD.
  const shakeMag = game.shake > 0 ? game.shake * 22 : 0;
  const shx = shakeMag ? (Math.random() - 0.5) * 2 * shakeMag : 0;
  const shy = shakeMag ? (Math.random() - 0.5) * 2 * shakeMag : 0;
  game.camera.x += shx;
  game.camera.y += shy;
  drawWorldLayers(ctx, game);
  game.camera.x -= shx;
  game.camera.y -= shy;
  drawHUD(ctx, game);
  drawBanner(ctx, game);
  drawControlsOverlay(ctx, game);
  if (game.craftOpen) drawCraftPanel(ctx, game);
  if (game.helpOpen) {
    ctx.fillStyle = 'rgba(10,14,10,0.92)';
    ctx.fillRect(VIEW_WIDTH / 2 - 260, 120, 520, 330);
    drawCentered(ctx, [
      { text: 'How to survive', font: 'bold 20px sans-serif', color: COLORS.hudAccent, gap: 34 },
      { text: 'Gather wood, stone, fiber and berries in the day.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Press C to craft: axe, torch, spear, campfire.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'At night wolves hunt. A lit campfire holds them off.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Eat with keys 1–3 to stay fed. Cook meat at a fire.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Sleep in a shelter to skip the night and heal.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Build a Signal Fire, stoke it with E, get rescued.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Press H to close this help.', font: '15px sans-serif', color: '#cfc6ae', gap: 26 },
    ], 170);
  }
  if (game.screen === 'over') {
    ctx.fillStyle = 'rgba(10, 6, 6, 0.78)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    drawCentered(ctx, [
      { text: '💀 You did not survive the isle', font: 'bold 34px sans-serif', color: '#ff8a7a', gap: 52 },
      { text: `Nights survived: ${game.daysSurvived}   ·   Wolves beaten: ${game.wolvesBeaten}`, font: '18px sans-serif', color: COLORS.hudText, gap: 34 },
      { text: 'Click or press R to try again — instantly', font: '16px sans-serif', color: '#cfc6ae', gap: 30 },
    ], 330);
  }
  if (game.screen === 'win') {
    ctx.fillStyle = 'rgba(8, 16, 10, 0.8)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    drawCentered(ctx, [
      { text: '🚢 Rescued!', font: 'bold 42px sans-serif', color: COLORS.hudAccent, gap: 58 },
      { text: `You survived ${game.daysSurvived} night${game.daysSurvived === 1 ? '' : 's'} on Ember Isle`, font: '20px sans-serif', color: COLORS.hudText, gap: 36 },
      { text: `Wolves beaten: ${game.wolvesBeaten}`, font: '18px sans-serif', color: COLORS.hudText, gap: 34 },
      { text: 'Click or press R to play again', font: '16px sans-serif', color: '#cfc6ae', gap: 30 },
    ], 320);
  }
}

function drawTitle(ctx, game) {
  // The real island behind the title: the game shows itself before it explains.
  drawWorldLayers(ctx, game);
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  g.addColorStop(0, 'rgba(10, 26, 34, 0.55)');
  g.addColorStop(0.55, 'rgba(10, 26, 20, 0.45)');
  g.addColorStop(1, 'rgba(8, 18, 12, 0.72)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const pulse = 0.75 + Math.sin(game.time * 3.2) * 0.25;
  drawCentered(ctx, [
    { text: '🔥 EMBER ISLE 🔥', font: 'bold 58px sans-serif', color: '#fff3d6', gap: 74 },
    { text: 'Gather by day. Hold the fire against wolves by night.', font: 'bold 21px sans-serif', color: '#ffe9a8', gap: 34 },
    { text: 'Light the signal fire to be rescued.', font: 'bold 21px sans-serif', color: '#ffe9a8', gap: 42 },
    { text: 'WASD move · Click to gather and fight · C craft · E interact', font: '16px sans-serif', color: '#e8e0c8', gap: 30 },
    { text: 'Night falls in about a minute — be ready.', font: '16px sans-serif', color: '#ffb3a7', gap: 44 },
  ], 215);
  ctx.globalAlpha = pulse;
  ctx.font = 'bold 22px sans-serif';
  ctx.fillStyle = COLORS.hudAccent;
  ctx.textAlign = 'center';
  ctx.fillText('— Click to begin —', VIEW_WIDTH / 2, 215 + 74 + 34 + 42 + 30 + 44);
  ctx.globalAlpha = 1;
}
