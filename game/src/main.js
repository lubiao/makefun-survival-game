// Ember Isle — the game itself: state, the tick, and the screens. The loop reads
// input, steps the world, and hands the frame to render.js. Nothing here draws;
// nothing in render.js decides.
import { VIEW_WIDTH, VIEW_HEIGHT, WORLD_PX, DAY_SECONDS, CYCLE_SECONDS } from './config.js';
import { makeIsland, findSpawn, NODE_TREE, NODE_ROCK, NODE_BUSH } from './island.js';
import { makePlayer, playerMove, playerStep, playerUseAt, playerEat, playerGive } from './player.js';
import { makeWolfPack, spawnWolf, wolvesStep, wolvesForNight } from './wolves.js';
import { makeWeather, initClouds, weatherStep, weatherStepRain, weatherIsNight } from './weather.js';
import { RECIPES, recipeAffordable, craftRecipe } from './crafting.js';
import { makeAudio, sfx } from './audio.js';
import { makeInput, moveVector, takeClick, takePressed } from './input.js';
import { render } from './render.js';
import { stageShot } from './shots.js';

export function makeGame(seed) {
  const island = makeIsland(seed);
  const spawn = findSpawn(island);
  const weather = makeWeather(seed);
  initClouds(weather);
  return {
    seed,
    island,
    player: makePlayer(spawn),
    pack: makeWolfPack(seed),
    weather,
    audio: makeAudio(),
    particles: [],
    toasts: [],
    camera: { x: spawn.x - VIEW_WIDTH / 2, y: spawn.y - VIEW_HEIGHT / 2 },
    time: 0,
    screen: 'title',
    craftOpen: false,
    helpOpen: false,
    craftRects: [],
    daysSurvived: 0,
    wolvesBeaten: 0,
    wolvesSpawnedTonight: 0,
    wolvesTonightTotal: 0,
    won: false,
    shotMode: null,
  };
}

function toast(game, text, kind) {
  game.toasts.push({ text, kind: kind ?? 'info', life: 2.2 });
  if (game.toasts.length > 5) game.toasts.shift();
}

function addParticles(game, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    game.particles.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s - 20,
      life: 0.6 + Math.random() * 0.5,
      maxLife: 1.1,
      size: 3 + Math.random() * 3,
      color,
    });
  }
  if (game.particles.length > 240) game.particles.splice(0, game.particles.length - 240);
}

function stepParticles(game, dt) {
  for (const pt of game.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 60 * dt;
    pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
  for (const t of game.toasts) t.life -= dt;
  game.toasts = game.toasts.filter((t) => t.life > 0);
}

function updateCamera(game) {
  const p = game.player;
  const tx = Math.max(0, Math.min(WORLD_PX - VIEW_WIDTH, p.x - VIEW_WIDTH / 2));
  const ty = Math.max(0, Math.min(WORLD_PX - VIEW_HEIGHT, p.y - VIEW_HEIGHT / 2));
  game.camera.x += (tx - game.camera.x) * 0.12;
  game.camera.y += (ty - game.camera.y) * 0.12;
}

/** Place a structure the player just crafted, right beside them. */
function placeStructure(game, kind) {
  const p = game.player;
  const x = p.x + (p.facing >= 0 ? 44 : -44);
  const y = p.y + 30;
  const s = { kind, x, y, lit: kind !== 'shelter', fuel: 100 };
  game.island.structures.push(s);
  if (kind === 'campfire') {
    addParticles(game, x, y, '#ff9a2e', 16, 50);
    toast(game, 'Campfire lit — warmth and light', 'craft');
  } else if (kind === 'shelter') {
    toast(game, 'Shelter built — sleep here to skip the night', 'craft');
  } else if (kind === 'signal') {
    toast(game, 'Signal fire built — light it to be rescued!', 'craft');
  }
  return s;
}

function trySleep(game) {
  const shelter = game.island.nearestStructure(game.player.x, game.player.y, 'shelter');
  if (!shelter || Math.hypot(shelter.x - game.player.x, shelter.y - game.player.y) > 90) {
    toast(game, 'No shelter nearby — build one first (C)', 'info');
    return;
  }
  // Sleep until dawn: skip the rest of the night, heal, and count the day survived.
  game.weather.time = 0;
  game.weather.day += 1;
  game.daysSurvived += 1;
  game.player.health = Math.min(100, game.player.health + 30);
  game.player.hunger = Math.max(0, game.player.hunger - 15);
  game.pack.spawnedTonight = 0;
  game.wolvesSpawnedTonight = 0;
  for (const w of game.pack.wolves) w.dead = true;
  toast(game, `You slept through the night — Day ${game.weather.day}`, 'craft');
  sfx.dawn(game.audio);
}

function tryLightSignal(game) {
  const signal = game.island.nearestStructure(game.player.x, game.player.y, 'signal');
  if (!signal || Math.hypot(signal.x - game.player.x, signal.y - game.player.y) > 80) return false;
  if (signal.lit) {
    game.screen = 'win';
    game.won = true;
    sfx.win(game.audio);
    return true;
  }
  return false;
}

/** One simulation tick. Input is the live keyboard/mouse, or the autopilot's. */
export function stepGame(game, input, dt) {
  game.time += dt;
  const p = game.player;
  const w = game.weather;
  if (game.screen !== 'play') return;

  const phase = weatherStep(w, dt);
  weatherStepRain(w, dt);
  if (phase === 'dawn') {
    game.daysSurvived += 1;
    game.pack.spawnedTonight = 0;
    game.wolvesSpawnedTonight = 0;
    toast(game, `Dawn of Day ${w.day} — you survived the night!`, 'craft');
    sfx.dawn(game.audio);
  }
  if (phase === 'dusk') {
    game.wolvesTonightTotal = wolvesForNight(w.day, 2);
    toast(game, 'Night falls — wolves are coming. Stay near fire!', 'fight');
  }
  // Night spawns: trickle wolves in while it is dark.
  if (weatherIsNight(w) && game.wolvesSpawnedTonight < game.wolvesTonightTotal) {
    game.wolvesSpawnedTonight += 1;
    spawnWolf(game.pack, game.island, w.day);
  }
  w.isNight = weatherIsNight(w);

  // Movement and actions.
  const mv = moveVector(input);
  if (!p.action) playerMove(p, game.island, mv.x, mv.y, dt);
  const click = takeClick(input);
  if (click && !game.craftOpen) {
    const wx = click.x + game.camera.x;
    const wy = click.y + game.camera.y;
    if (tryLightSignal(game)) return;
    playerUseAt(p, game.island, game.pack.wolves, wx, wy);
  }
  if (takePressed(input, 'e')) {
    const fire = game.island.nearestStructure(p.x, p.y, 'campfire');
    if (fire && Math.hypot(fire.x - p.x, fire.y - p.y) < 80 && !fire.lit) {
      fire.lit = true;
      toast(game, 'Campfire lit', 'craft');
      sfx.craft(game.audio);
    } else if (tryLightSignal(game)) {
      return;
    } else {
      const shelter = game.island.nearestStructure(p.x, p.y, 'shelter');
      if (shelter && Math.hypot(shelter.x - p.x, shelter.y - p.y) < 90) trySleep(game);
    }
  }
  if (takePressed(input, 'c')) {
    game.craftOpen = !game.craftOpen;
    sfx.click(game.audio);
  }
  if (takePressed(input, 'h')) game.helpOpen = !game.helpOpen;
  if (takePressed(input, 'm')) {
    game.audio.muted = !game.audio.muted;
    toast(game, game.audio.muted ? 'Sound off' : 'Sound on', 'info');
  }
  if (takePressed(input, '1')) void playerEat(p, 'berry');
  if (takePressed(input, '2')) void playerEat(p, 'cooked');
  if (takePressed(input, '3')) void playerEat(p, 'meat');
  if (game.craftOpen && click) {
    for (const r of game.craftRects) {
      if (click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h) {
        const nearFire = !!game.island.nearestStructure(p.x, p.y, 'campfire');
        if (recipeAffordable(p, r.recipe, nearFire)) {
          const placed = craftRecipe(p, r.recipe);
          if (placed) placeStructure(game, placed);
          else toast(game, `Crafted ${r.recipe.name}!`, 'craft');
          sfx.craft(game.audio);
        }
        break;
      }
    }
  }

  const toasts = playerStep(p, game.island, game.pack.wolves, w, dt);
  for (const t of toasts) {
    toast(game, t.text, t.kind);
    if (t.kind === 'gather') sfx.chop(game.audio);
    if (t.kind === 'fight') sfx.wolfDie(game.audio);
  }
  const events = wolvesStep(game.pack, game.island, p, dt);
  for (const e of events) {
    if (e.type === 'bite') {
      toast(game, `Bitten! -${e.damage} health`, 'fight');
      sfx.hurt(game.audio);
    } else if (e.type === 'growl') {
      sfx.growl(game.audio, Math.hypot(e.x - p.x, e.y - p.y) < 300);
    }
  }
  game.wolvesBeaten = game.pack.wolves.filter((x) => x.dead).length;
  stepParticles(game, dt);
  updateCamera(game);
  if (p.dead && game.screen === 'play') game.screen = 'over';
}

function bindLoop(canvas, game) {
  const ctx = canvas.getContext('2d');
  const input = makeInput(canvas);
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game.screen === 'play') stepGame(game, input, dt);
    else game.time += dt;
    render(ctx, game);
    if (game.screen === 'title' || game.screen === 'over' || game.screen === 'win') {
      const click = takeClick(input);
      if (click || takePressed(input, 'r', 'Enter', ' ')) {
        const fresh = makeGame(game.seed);
        Object.assign(game, fresh, { audio: game.audio });
        game.screen = 'play';
      }
    }
    requestAnimationFrame(frame);
  };
  canvas.width = VIEW_WIDTH;
  canvas.height = VIEW_HEIGHT;
  requestAnimationFrame(frame);
}

export function startGame(canvas) {
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') ?? 1);
  const shot = params.get('shot');
  const game = makeGame(seed);
  if (shot) {
    game.shotMode = shot;
    const screen = stageShot(shot, game);
    game.screen = screen;
    game.craftOpen = shot === 'craft';
    render(canvas.getContext('2d'), game);
    return game;
  }
  game.screen = 'title';
  bindLoop(canvas, game);
  return game;
}
