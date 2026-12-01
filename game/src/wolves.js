// Ember Isle — the night threat. Wolves spawn at the map edge after dark, hunt the
// player by scent, circle a lit campfire instead of charging through it, and bite
// when they close in. A dead wolf is meat.
import { WOLF_SPEED, WOLF_HEALTH, WOLF_BITE_DAMAGE, WOLF_BITE_SECONDS, WORLD_PX } from './config.js';
import { makeRng } from './random.js';

export function makeWolfPack(seed) {
  return { rng: makeRng(seed ^ 0x9e3779b9), wolves: [], spawnedTonight: 0 };
}

export function spawnWolf(pack, island, night) {
  const angle = pack.rng.range(0, Math.PI * 2);
  const r = WORLD_PX / 2 - 40;
  const x = WORLD_PX / 2 + Math.cos(angle) * r;
  const y = WORLD_PX / 2 + Math.sin(angle) * r;
  const wx = Math.max(60, Math.min(WORLD_PX - 60, x));
  const wy = Math.max(60, Math.min(WORLD_PX - 60, y));
  const wolf = {
    x: wx,
    y: wy,
    hp: WOLF_HEALTH + night * 4,
    maxHp: WOLF_HEALTH + night * 4,
    speed: WOLF_SPEED + night * 4,
    biteTimer: 0,
    growlTimer: pack.rng.range(2, 6),
    dead: false,
    phase: pack.rng.range(0, Math.PI * 2),
  };
  pack.wolves.push(wolf);
  return wolf;
}

/** How many wolves this night should hold in total. */
export function wolvesForNight(day, base) {
  return Math.min(2 + day, base + Math.floor(day / 2));
}

/** One tick of every living wolf. Returns toasts (growls are sound cues, not toasts). */
export function wolvesStep(pack, island, player, dt) {
  const events = [];
  for (const w of pack.wolves) {
    if (w.dead) continue;
    w.phase += dt * 6;
    w.biteTimer -= dt;
    w.growlTimer -= dt;
    if (w.growlTimer <= 0) {
      w.growlTimer = pack.rng.range(5, 9);
      events.push({ type: 'growl', x: w.x, y: w.y });
    }
    const dx = player.x - w.x;
    const dy = player.y - w.y;
    const dist = Math.hypot(dx, dy) || 1;
    // A lit campfire holds wolves at bay: they pace around it instead of charging.
    const fire = island.nearestStructure(w.x, w.y, 'campfire');
    const fireNear = fire && fire.lit && Math.hypot(fire.x - w.x, fire.y - w.y) < 150;
    const playerNearFire = fire && fire.lit && Math.hypot(fire.x - player.x, fire.y - player.y) < 120;
    let mx = dx / dist;
    let my = dy / dist;
    if (fireNear && playerNearFire) {
      // Circle the fire, looking for an opening.
      const fx = w.x - fire.x;
      const fy = w.y - fire.y;
      const fd = Math.hypot(fx, fy) || 1;
      mx = -fy / fd;
      my = fx / fd;
      if (fd > 170) {
        mx = -fx / fd;
        my = -fy / fd;
      }
    }
    const step = w.speed * dt;
    const nx = w.x + mx * step;
    const ny = w.y + my * step;
    if (island.isWalkable(nx, ny)) {
      w.x = nx;
      w.y = ny;
    } else if (island.isWalkable(nx, w.y)) w.x = nx;
    else if (island.isWalkable(w.x, ny)) w.y = ny;
    if (dist < 30 && w.biteTimer <= 0 && !player.dead) {
      w.biteTimer = WOLF_BITE_SECONDS;
      player.health = Math.max(0, player.health - WOLF_BITE_DAMAGE);
      player.hurtFlash = 0.5;
      events.push({ type: 'bite', damage: WOLF_BITE_DAMAGE });
      if (player.health <= 0) player.dead = true;
    }
  }
  return events;
}
