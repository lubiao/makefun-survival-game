// Ember Isle — everything the eye sees. One canvas, drawn in layers: the island, the
// things on it, the night light, the weather, then the HUD. All art is drawn code;
// the game ships no image files.
import { TILE, WORLD_PX, VIEW_WIDTH, VIEW_HEIGHT, COLORS } from './config.js';
import { NODE_TREE, NODE_ROCK, NODE_BUSH, TILE_WATER_DEEP, TILE_WATER, TILE_SAND, TILE_GRASS, TILE_FOREST } from './island.js';
import { ITEM_INFO, TOOL_INFO, RECIPES, recipeAffordable } from './crafting.js';
import { clockText, daylight } from './weather.js';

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
  const sx = n.x - game.camera.x;
  const sy = n.y - game.camera.y;
  if (sx < -60 || sy < -60 || sx > VIEW_WIDTH + 60 || sy > VIEW_HEIGHT + 60) return;
  if (!n.alive) return;
  if (n.kind === NODE_TREE) {
    const sway = Math.sin(game.time * 1.2 + n.sway) * 3;
    ctx.fillStyle = COLORS.treeTrunk;
    ctx.fillRect(sx - 3, sy - 6, 6, 20);
    ctx.fillStyle = COLORS.treeLeaf;
    ctx.beginPath();
    ctx.arc(sx + sway, sy - 16, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLORS.treeLeafLight;
    ctx.beginPath();
    ctx.arc(sx + sway - 5, sy - 21, 10, 0, Math.PI * 2);
    ctx.fill();
    if (n.hp < n.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(sx - 12, sy - 38, 24, 4);
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(sx - 12, sy - 38, 24 * (n.hp / n.maxHp), 4);
    }
  } else if (n.kind === NODE_ROCK) {
    ctx.fillStyle = COLORS.rockDark;
    ctx.beginPath();
    ctx.moveTo(sx - 15, sy + 8);
    ctx.lineTo(sx - 9, sy - 12);
    ctx.lineTo(sx + 6, sy - 14);
    ctx.lineTo(sx + 15, sy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.rock;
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
}

function drawStructure(ctx, game, s) {
  const sx = s.x - game.camera.x;
  const sy = s.y - game.camera.y;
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
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(sx - 4, sy - 34, 8, 44);
    ctx.fillStyle = COLORS.treeLeaf;
    ctx.beginPath();
    ctx.arc(sx, sy - 36, 16, 0, Math.PI * 2);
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
      ctx.fillStyle = 'rgba(220,220,220,0.5)';
      ctx.fillRect(sx - 5, sy - 130, 10, 84);
    }
  }
}

function drawWolf(ctx, game, w) {
  const sx = w.x - game.camera.x;
  const sy = w.y - game.camera.y;
  const bob = Math.sin(w.phase) * 2;
  const dir = game.player.x >= w.x ? 1 : -1;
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
  ctx.fillStyle = '#a39a8c';
  ctx.strokeStyle = COLORS.wolfDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(sx, sy + bob, 19, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Head: a snout pointing at the player, with two ears.
  ctx.fillStyle = '#a39a8c';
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

function drawLighting(ctx, game) {
  const lctx = lightCanvas.getContext('2d');
  const night = game.weather.time >= 150;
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
  hole(p.x - game.camera.x, p.y - game.camera.y, 90, 0.75);
  if (p.tools.torch) hole(p.x - game.camera.x, p.y - game.camera.y, 130, 0.85);
  for (const s of game.island.structures) {
    if (s.lit) {
      const r = s.kind === 'signal' ? 260 : 200;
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

function drawHUD(ctx, game) {
  const p = game.player;
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(12, 12, 250, 92);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  bar(ctx, 22, 22, 230, 18, p.health / 100, '#e5484d', `❤ ${Math.ceil(p.health)}`);
  bar(ctx, 22, 46, 230, 18, p.hunger / 100, '#f5a623', `🍖 ${Math.ceil(p.hunger)}`);
  bar(ctx, 22, 70, 230, 18, p.warmth / 100, '#4da3ff', `🔥 ${Math.ceil(p.warmth)}`);
  // Day clock, top centre.
  ctx.fillStyle = COLORS.hudBack;
  const clock = clockText(game.weather);
  ctx.font = 'bold 17px sans-serif';
  const cw = ctx.measureText(clock).width + 28;
  ctx.fillRect(VIEW_WIDTH / 2 - cw / 2, 12, cw, 34);
  ctx.fillStyle = COLORS.hudText;
  ctx.textAlign = 'center';
  ctx.fillText(clock, VIEW_WIDTH / 2, 35);
  const night = game.weather.time >= 150;
  ctx.fillText(night ? '🌙 Night — wolves hunt' : game.weather.raining ? '🌧 Rain — stay warm' : '☀️ Day — gather', VIEW_WIDTH / 2, 62);
  // Objective, top right.
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(VIEW_WIDTH - 322, 12, 310, 52);
  ctx.fillStyle = COLORS.hudAccent;
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Survive the isle — build a Signal Fire', VIEW_WIDTH - 310, 32);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '13px sans-serif';
  ctx.fillText(`Days survived: ${game.daysSurvived}   Wolves beaten: ${game.wolvesBeaten}`, VIEW_WIDTH - 310, 52);
  // Inventory hotbar, bottom centre.
  const slots = [
    ...Object.entries(p.items).map(([id, count]) => ({ id, count, icon: ITEM_INFO[id].icon, name: ITEM_INFO[id].name })),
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
  // Hints, bottom left.
  ctx.fillStyle = COLORS.hudBack;
  ctx.fillRect(12, VIEW_HEIGHT - 66, 300, 54);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('WASD move · Click gather / fight · E pick up', 22, VIEW_HEIGHT - 46);
  ctx.fillText('C craft · 1–6 eat · M mute · H help', 22, VIEW_HEIGHT - 26);
  // Toasts.
  ctx.textAlign = 'center';
  game.toasts.forEach((t, i) => {
    ctx.globalAlpha = Math.max(0, t.life / 2.2);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillStyle = t.kind === 'fight' ? '#ffb3a7' : '#ffe9a8';
    ctx.fillText(t.text, VIEW_WIDTH / 2, VIEW_HEIGHT - 120 - i * 24);
  });
  ctx.globalAlpha = 1;
}

function drawCraftPanel(ctx, game) {
  const p = game.player;
  const nearFire = !!game.island.nearestStructure(p.x, p.y, 'campfire');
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
    ctx.fillStyle = ok ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
    ctx.fillRect(px + 12, y, panelW - 24, 40);
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(r.icon, px + 22, y + 28);
    ctx.fillStyle = ok ? COLORS.hudText : '#8a8272';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(r.name, px + 56, y + 19);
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

export function render(ctx, game) {
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = '#0e1a24';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  if (game.screen === 'title') {
    drawTitle(ctx, game);
    return;
  }
  drawWorld(ctx, game);
  for (const n of game.island.nodes) drawNode(ctx, game, n);
  for (const s of game.island.structures) drawStructure(ctx, game, s);
  for (const w of game.pack.wolves) if (!w.dead) drawWolf(ctx, game, w);
  drawParticles(ctx, game);
  drawPlayer(ctx, game);
  drawLighting(ctx, game);
  drawWeatherFx(ctx, game);
  drawHUD(ctx, game);
  if (game.craftOpen) drawCraftPanel(ctx, game);
  if (game.helpOpen) {
    ctx.fillStyle = 'rgba(10,14,10,0.92)';
    ctx.fillRect(VIEW_WIDTH / 2 - 260, 120, 520, 330);
    drawCentered(ctx, [
      { text: 'How to survive', font: 'bold 20px sans-serif', color: COLORS.hudAccent, gap: 34 },
      { text: 'Gather wood, stone, fiber and berries in the day.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Press C to craft: axe, torch, spear, campfire.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'At night wolves hunt. A lit campfire holds them off.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Eat berries (click them in the hotbar) to stay fed.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Cook meat at a fire. Sleep in a shelter to skip night.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Build a Signal Fire and light it to be rescued.', font: '15px sans-serif', color: COLORS.hudText, gap: 26 },
      { text: 'Press H to close this help.', font: '15px sans-serif', color: '#cfc6ae', gap: 26 },
    ], 170);
  }
  if (game.screen === 'over') {
    ctx.fillStyle = 'rgba(10, 6, 6, 0.78)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    drawCentered(ctx, [
      { text: 'You did not survive the isle', font: 'bold 34px sans-serif', color: '#ff8a7a', gap: 52 },
      { text: `Days survived: ${game.daysSurvived}   ·   Wolves beaten: ${game.wolvesBeaten}`, font: '18px sans-serif', color: COLORS.hudText, gap: 34 },
      { text: 'Click or press R to try again', font: '16px sans-serif', color: '#cfc6ae', gap: 30 },
    ], 330);
  }
  if (game.screen === 'win') {
    ctx.fillStyle = 'rgba(8, 16, 10, 0.8)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    drawCentered(ctx, [
      { text: '🚢 Rescued!', font: 'bold 38px sans-serif', color: COLORS.hudAccent, gap: 56 },
      { text: 'A passing ship saw your signal fire.', font: '18px sans-serif', color: COLORS.hudText, gap: 34 },
      { text: `Days survived: ${game.daysSurvived}   ·   Wolves beaten: ${game.wolvesBeaten}`, font: '18px sans-serif', color: COLORS.hudText, gap: 34 },
      { text: 'Click or press R to play again', font: '16px sans-serif', color: '#cfc6ae', gap: 30 },
    ], 320);
  }
}

function drawTitle(ctx, game) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  g.addColorStop(0, '#1d4e63');
  g.addColorStop(0.55, '#2e6b4f');
  g.addColorStop(1, '#123524');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = '#f5d76e';
  ctx.beginPath();
  ctx.arc(1050, 130, 55, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(300, 150, 120, 30, 0, 0, Math.PI * 2);
  ctx.ellipse(700, 100, 150, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9c27a';
  ctx.beginPath();
  ctx.ellipse(VIEW_WIDTH / 2, 720, 620, 130, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#2f7a33';
  ctx.beginPath();
  ctx.arc(420, 640, 46, 0, Math.PI * 2);
  ctx.arc(860, 650, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.fire;
  ctx.beginPath();
  ctx.arc(640, 640, 16, 0, Math.PI * 2);
  ctx.fill();
  drawCentered(ctx, [
    { text: '🔥 EMBER ISLE 🔥', font: 'bold 56px sans-serif', color: '#fff3d6', gap: 70 },
    { text: 'Shipwrecked. Alone. Survive the nights, build a signal fire, get home.', font: '20px sans-serif', color: '#ffe9a8', gap: 36 },
    { text: 'WASD move · Click to gather and fight · C craft · E pick up', font: '17px sans-serif', color: '#e8e0c8', gap: 30 },
    { text: 'Gather by day. Wolves hunt by night. Fire keeps you alive.', font: '17px sans-serif', color: '#e8e0c8', gap: 30 },
    { text: '— Click to begin —', font: 'bold 20px sans-serif', color: COLORS.hudAccent, gap: 44 },
  ], 250);
}
