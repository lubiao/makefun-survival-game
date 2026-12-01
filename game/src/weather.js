// Ember Isle — the clock and the sky. A full day is a day phase and a night phase;
// the time of day decides the light, the cold, and when the wolves come. Rain is a
// passing mood that chills the player and dims the fire.
import { DAY_SECONDS, NIGHT_SECONDS, CYCLE_SECONDS } from './config.js';
import { makeRng } from './random.js';

export function makeWeather(seed) {
  return {
    rng: makeRng(seed ^ 0x51ed),
    time: 15, // seconds into the cycle; the game opens in early morning, night ~65s away
    raining: false,
    rainTimer: 45,
    rainStrength: 0,
    clouds: [],
    day: 1,
  };
}

export function initClouds(weather) {
  for (let i = 0; i < 7; i += 1) {
    weather.clouds.push({
      x: weather.rng.range(0, 2048),
      y: weather.rng.range(0, 2048),
      r: weather.rng.range(90, 190),
      speed: weather.rng.range(4, 9),
    });
  }
}

/** Advance the clock. Returns 'dawn' | 'dusk' | null on phase changes. */
export function weatherStep(weather, dt) {
  const before = weather.time;
  weather.time += dt;
  if (weather.time >= CYCLE_SECONDS) {
    weather.time -= CYCLE_SECONDS;
    weather.day += 1;
    return 'dawn';
  }
  if (before < DAY_SECONDS && weather.time >= DAY_SECONDS) return 'dusk';
  return null;
}

export function weatherIsNight(weather) {
  return weather.time >= DAY_SECONDS;
}

/** Seconds until the next phase change (dusk by day, dawn by night). */
export function secondsToPhaseChange(weather) {
  return weatherIsNight(weather) ? CYCLE_SECONDS - weather.time : DAY_SECONDS - weather.time;
}

/** 0..1 progress through the current phase (day or night). */
export function phaseProgress(weather) {
  return weatherIsNight(weather)
    ? (weather.time - DAY_SECONDS) / NIGHT_SECONDS
    : weather.time / DAY_SECONDS;
}

/** 0 at dawn, 1 at dusk, 0..1 through the night. */
export function daylight(weather) {
  if (!weatherIsNight(weather)) {
    const t = weather.time / DAY_SECONDS;
    return t < 0.12 ? 0.35 + (t / 0.12) * 0.65 : t > 0.85 ? 1 - ((t - 0.85) / 0.15) * 0.45 : 1;
  }
  const t = (weather.time - DAY_SECONDS) / NIGHT_SECONDS;
  return 0.55 - Math.sin(t * Math.PI) * 0.4;
}

export function weatherStepRain(weather, dt) {
  weather.rainTimer -= dt;
  if (weather.rainTimer <= 0) {
    weather.raining = !weather.raining;
    weather.rainTimer = weather.raining ? weather.rng.range(20, 45) : weather.rng.range(40, 90);
    weather.rainStrength = weather.raining ? weather.rng.range(0.4, 1) : 0;
  }
  for (const c of weather.clouds) {
    c.x += c.speed * dt;
    if (c.x - c.r > 2048) c.x = -c.r;
  }
}

/** Clock text for the HUD, e.g. "Day 2 · 21:40". */
export function clockText(weather) {
  const t = weather.time;
  const hours = 6 + (t / CYCLE_SECONDS) * 24;
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours % 1) * 60);
  return `Day ${weather.day} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
