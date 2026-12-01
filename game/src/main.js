// Survive the island: gather by day, hold the fire against wolves by night, light
// the signal fire to be rescued. Ember Isle — the game itself: state, the tick,
// and the screens. The loop reads input, steps the world, and hands the frame to
// render.js. Nothing here draws; nothing in render.js decides.
import { VIEW_WIDTH, VIEW_HEIGHT, WORLD_PX, WOLF_SPAWN_INTERVAL, SIGNAL_BUILD_SECONDS } from './config.js';
import { makeIsland, findSpawn, plantStarterGrove } from './island.js';
import { makePlayer, playerMove, playerStep, playerUseAt, playerEat } from './player.js';
import { makeWolfPack, spawnWolf, wolvesStep, wolvesForNight } from './wolves.js';
import { makeWeather, initClouds, weatherStep, weatherStepRain, weatherIsNight } from './weather.js';
import { recipeAffordable, craftRecipe } from './crafting.js';
import { makeAudio, sfx } from './audio.js';
import { makeInput, moveVector, takeClick, takePressed } from './input.js';
import { render } from './render.js';
import { stageShot } from './shots.js';

export function makeGame(seed) {
  const island = makeIsland(seed);
  const spawn = findSpawn(island);
  plantStarterGrove(island, spawn);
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
    popups: [],
    banner: null,
    shake: 0,
    camera: { x: spawn.x - VIEW_WIDTH / 2, y: spawn.y - VIEW_HEIGHT / 2 },
    time: 0,
    playTime: 0,
    screen: 'title',
    craftOpen: false,
    helpOpen: false,
    showControls: true,
    craftRects: [],
    daysSurvived: 0,
    wolvesBeaten: 0,
    wolvesSpawnedTonight: 0,
    wolvesTonightTotal: 0,
    wolfSpawnTimer: 0,
    winTimer: -1,
    won: false,
    shotMode: null,
  };
}

function toast(game, text, kind) {
  game.toasts.push({ text, kind: kind ?? 'info', life: 2.2 });
  if (game.toasts.length > 5) game.toasts.shift();
}

/** A floating "+2 Wood" label that rises from where the work happened. */
function addPopup(game, x, y, text, kind) {
  game.popups.push({ x, y, text, kind: kind ?? 'gather', life: 1.15, maxLife: 1.15 });
  if (game.popups.length > 24) game.popups.shift();
}

/** A big centered announcement: night falls, dawn breaks, the fire is lit. */
function setBanner(game, text, sub, kind) {
  game.banner = { text, sub: sub ?? '', kind: kind ?? 'info', life: 3.4, maxLife: 3.4 };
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

function stepFx(game, dt) {
  for (const pt of game.particles) {
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vy += 60 * dt;
    pt.life -= dt;
  }
  game.particles = game.particles.filter((pt) => pt.life > 0);
  for (const t of game.toasts) t.life -= dt;
  game.toasts = game.toasts.filter((t) => t.life > 0);
  for (const pp of game.popups) {
    pp.y -= 34 * dt;
    pp.life -= dt;
  }
  game.popups = game.popups.filter((pp) => pp.life > 0);
  if (game.banner) {
    game.banner.life -= dt;
    if (game.banner.life <= 0) game.banner = null;
  }
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt);
  for (const n of game.island.nodes) if (n.flash > 0) n.flash -= dt;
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
  const s = { kind, x, y, lit: kind === 'campfire', fuel: 100, build: kind === 'signal' ? 0 : 1 };
  game.island.structures.push(s);
  if (kind === 'campfire') {
    addParticles(game, x, y, '#ff9a2e', 16, 50);
    toast(game, 'Campfire lit — warmth and light', 'craft');
    setBanner(game, '🔥 Campfire lit', 'Wolves keep their distance from the fire', 'craft');
  } else if (kind === 'shelter') {
    toast(game, 'Shelter built — sleep here to skip the night', 'craft');
  } else if (kind === 'signal') {
    toast(game, 'Signal fire raising — press E beside it to stoke it faster!', 'craft');
    setBanner(game, '📣 Signal fire raising…', 'Keep it safe until it catches', 'craft');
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
  setBanner(game, `☀️ Dawn of Day ${game.weather.day}`, 'You slept through the night', 'craft');
  sfx.dawn(game.audio);
}

/** Stoke the signal fire: each press beside it hurries the build along. */
function tryStokeSignal(game) {
  const signal = game.island.nearestStructure(game.player.x, game.player.y, 'signal');
  if (!signal || Math.hypot(signal.x - game.player.x, signal.y - game.player.y) > 90) return false;
  if (signal.build < 1) {
    signal.build = Math.min(1, signal.build + 0.3);
    addParticles(game, signal.x, signal.y - 20, '#ff9a2e', 10, 45);
    sfx.craft(game.audio);
    return true;
  }
  return false;
}

/** Advance the signal fire's build; when it catches, the rescue is on its way. */
function stepSignal(game, dt) {
  const signal = game.island.structures.find((s) => s.kind === 'signal');
  if (!signal || signal.lit) return;
  signal.build = Math.min(1, signal.build + dt / SIGNAL_BUILD_SECONDS);
  if (Math.random() < dt * 6) addParticles(game, signal.x, signal.y - 24, '#ffd94d', 2, 30);
  if (signal.build >= 1) {
    signal.lit = true;
    game.won = true;
    game.winTimer = 1.6;
    setBanner(game, '🔥 The signal fire burns!', 'A ship will see the smoke…', 'craft');
    addParticles(game, signal.x, signal.y - 30, '#ff9a2e', 26, 70);
    sfx.win(game.audio);
  }
}

/** One simulation tick. Input is the live keyboard/mouse, or the autopilot's. */
export function stepGame(game, input, dt) {
  game.time += dt;
  const p = game.player;
  const w = game.weather;
  if (game.screen !== 'play') return;
  game.playTime += dt;

  const phase = weatherStep(w, dt);
  weatherStepRain(w, dt);
  if (phase === 'dawn') {
    game.daysSurvived += 1;
    game.pack.spawnedTonight = 0;
    game.wolvesSpawnedTonight = 0;
    setBanner(game, `☀️ Dawn — you survived Night ${game.daysSurvived}!`, `Day ${w.day}: gather, build, be ready for dark`, 'craft');
    sfx.dawn(game.audio);
  }
  if (phase === 'dusk') {
    game.wolvesTonightTotal = wolvesForNight(w.day, 2);
    game.wolvesSpawnedTonight = 0;
    game.wolfSpawnTimer = 0;
    setBanner(game, '🌙 Night falls — wolves are coming!', 'Stay near your campfire and fight them off', 'fight');
  }
  // Night spawns: the first wolf arrives at once, the rest trickle in.
  if (weatherIsNight(w) && game.wolvesSpawnedTonight < game.wolvesTonightTotal) {
    game.wolfSpawnTimer -= dt;
    if (game.wolfSpawnTimer <= 0) {
      game.wolfSpawnTimer = WOLF_SPAWN_INTERVAL;
      game.wolvesSpawnedTonight += 1;
      spawnWolf(game.pack, game.island, w.day, p);
    }
  }
  w.isNight = weatherIsNight(w);

  // Movement and actions.
  const mv = moveVector(input);
  if (game.showControls && (mv.x !== 0 || mv.y !== 0)) game.showControls = false;
  if (game.playTime > 8) game.showControls = false;
  if (!p.action) playerMove(p, game.island, mv.x, mv.y, dt);
  const click = takeClick(input);
  if (click) game.showControls = false;
  if (click && !game.craftOpen) {
    const wx = click.x + game.camera.x;
    const wy = click.y + game.camera.y;
    if (!tryStokeSignal(game)) playerUseAt(p, game.island, game.pack.wolves, wx, wy);
  }
  if (takePressed(input, 'e')) {
    const fire = game.island.nearestStructure(p.x, p.y, 'campfire');
    if (fire && Math.hypot(fire.x - p.x, fire.y - p.y) < 80 && !fire.lit) {
      fire.lit = true;
      toast(game, 'Campfire lit', 'craft');
      sfx.craft(game.audio);
    } else if (tryStokeSignal(game)) {
      // stoked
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
  const eat = (item, label) => {
    if (playerEat(p, item)) {
      addPopup(game, p.x, p.y - 34, label, 'craft');
      sfx.click(game.audio);
    }
  };
  if (takePressed(input, '1')) eat('berry', '+18 food');
  if (takePressed(input, '2')) eat('cooked', '+42 food');
  if (takePressed(input, '3')) eat('meat', '+10 food');
  if (game.craftOpen && click) {
    for (const r of game.craftRects) {
      if (click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h) {
        const nearFire = !!game.island.nearestStructure(p.x, p.y, 'campfire');
        if (recipeAffordable(p, r.recipe, nearFire)) {
          const placed = craftRecipe(p, r.recipe);
          if (placed) placeStructure(game, placed);
          else {
            toast(game, `Crafted ${r.recipe.name}!`, 'craft');
            addPopup(game, p.x, p.y - 34, `${r.recipe.icon} ${r.recipe.name}`, 'craft');
          }
          sfx.craft(game.audio);
        }
        break;
      }
    }
  }

  const toasts = playerStep(p, game.island, game.pack.wolves, w, dt);
  for (const t of toasts) {
    if (t.x !== undefined) addPopup(game, t.x, t.y, t.text, t.kind);
    else toast(game, t.text, t.kind);
    if (t.kind === 'gather') {
      sfx.chop(game.audio);
      if (t.x !== undefined) addParticles(game, t.x, t.y + 18, '#8a6b45', 6, 40);
    }
    if (t.kind === 'hit' && t.x !== undefined) addParticles(game, t.x, t.y + 24, '#c9c2b4', 7, 55);
    if (t.kind === 'fight') {
      sfx.wolfDie(game.audio);
      if (t.x !== undefined) addParticles(game, t.x, t.y + 30, '#ff8a7a', 12, 60);
    }
  }
  const events = wolvesStep(game.pack, game.island, p, dt);
  for (const e of events) {
    if (e.type === 'bite') {
      game.shake = 0.35;
      addPopup(game, p.x, p.y - 36, `-${e.damage}`, 'hurt');
      sfx.hurt(game.audio);
    } else if (e.type === 'growl') {
      sfx.growl(game.audio, Math.hypot(e.x - p.x, e.y - p.y) < 300);
    }
  }
  game.wolvesBeaten = game.pack.wolves.filter((x) => x.dead).length;
  stepSignal(game, dt);
  if (game.winTimer > 0) {
    game.winTimer -= dt;
    if (game.winTimer <= 0 && game.screen === 'play') game.screen = 'win';
  }
  stepFx(game, dt);
  updateCamera(game);
  if (p.dead && game.screen === 'play') game.screen = 'over';
}

function beginPlay(game) {
  game.screen = 'play';
  setBanner(game, '☀️ Day 1 — gather before dark!', 'Chop trees, mine stone, craft a campfire (C)', 'craft');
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
        beginPlay(game);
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
