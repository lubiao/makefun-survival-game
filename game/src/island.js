// Ember Isle — the island itself: tile terrain, resource nodes and placed structures.
// Tiles: 0 deep water, 1 water, 2 sand, 3 grass, 4 forest floor. Trees, rocks and berry
// bushes are nodes standing on tiles; campfires and shelters are built by the player.
import { TILE, WORLD_TILES } from './config.js';
import { makeRng } from './random.js';

export const TILE_WATER_DEEP = 0;
export const TILE_WATER = 1;
export const TILE_SAND = 2;
export const TILE_GRASS = 3;
export const TILE_FOREST = 4;

export const NODE_TREE = 'tree';
export const NODE_ROCK = 'rock';
export const NODE_BUSH = 'bush';

export function makeIsland(seed) {
  const rng = makeRng(seed);
  const tiles = new Uint8Array(WORLD_TILES * WORLD_TILES);
  const shade = new Float32Array(WORLD_TILES * WORLD_TILES);
  const cx = WORLD_TILES / 2;
  const cy = WORLD_TILES / 2;

  // A blobby island: distance from centre plus wobbled noise decides the shore.
  for (let y = 0; y < WORLD_TILES; y += 1) {
    for (let x = 0; x < WORLD_TILES; x += 1) {
      const dx = (x - cx) / cx;
      const dy = (y - cy) / cy;
      const wobble = 0.16 * Math.sin(x * 0.35 + seed) + 0.12 * Math.cos(y * 0.29 - seed * 0.7);
      const d = Math.sqrt(dx * dx + dy * dy) + wobble;
      let t = TILE_WATER_DEEP;
      if (d < 0.62) t = TILE_WATER;
      if (d < 0.55) t = TILE_SAND;
      if (d < 0.5) t = TILE_GRASS;
      tiles[y * WORLD_TILES + x] = t;
      shade[y * WORLD_TILES + x] = rng.range(-0.06, 0.06);
    }
  }
  // Forest patches grow on the grass.
  for (let patch = 0; patch < 9; patch += 1) {
    const px = rng.int(10, WORLD_TILES - 10);
    const py = rng.int(10, WORLD_TILES - 10);
    const r = rng.int(3, 6);
    for (let y = py - r; y <= py + r; y += 1) {
      for (let x = px - r; x <= px + r; x += 1) {
        if (x < 1 || y < 1 || x >= WORLD_TILES - 1 || y >= WORLD_TILES - 1) continue;
        if ((x - px) * (x - px) + (y - py) * (y - py) <= r * r && tiles[y * WORLD_TILES + x] === TILE_GRASS) {
          tiles[y * WORLD_TILES + x] = TILE_FOREST;
        }
      }
    }
  }

  const nodes = [];
  const addNode = (kind, tx, ty) => {
    nodes.push({
      kind,
      x: tx * TILE + TILE / 2 + rng.range(-6, 6),
      y: ty * TILE + TILE / 2 + rng.range(-6, 6),
      hp: kind === NODE_TREE ? 2 : kind === NODE_ROCK ? 3 : 2,
      maxHp: kind === NODE_TREE ? 2 : kind === NODE_ROCK ? 3 : 2,
      sway: rng.range(0, Math.PI * 2),
      alive: true,
      flash: 0,
    });
  };
  for (let y = 1; y < WORLD_TILES - 1; y += 1) {
    for (let x = 1; x < WORLD_TILES - 1; x += 1) {
      const t = tiles[y * WORLD_TILES + x];
      if (t === TILE_FOREST && rng.chance(0.6)) addNode(NODE_TREE, x, y);
      else if (t === TILE_GRASS && rng.chance(0.09)) addNode(NODE_ROCK, x, y);
      else if (t === TILE_GRASS && rng.chance(0.07)) addNode(NODE_BUSH, x, y);
    }
  }

  // A freshwater pond near the middle, for looks and for the "drink" flavour.
  const pond = { x: (cx + 6) * TILE, y: (cy - 4) * TILE, r: 3.4 * TILE };

  return {
    seed,
    tiles,
    shade,
    nodes,
    pond,
    structures: [], // { kind: 'campfire' | 'shelter' | 'signal', x, y, lit, fuel }
    tileAt(px, py) {
      const tx = Math.floor(px / TILE);
      const ty = Math.floor(py / TILE);
      if (tx < 0 || ty < 0 || tx >= WORLD_TILES || ty >= WORLD_TILES) return TILE_WATER_DEEP;
      return tiles[ty * WORLD_TILES + tx];
    },
    isWalkable(px, py) {
      const t = this.tileAt(px, py);
      return t === TILE_SAND || t === TILE_GRASS || t === TILE_FOREST;
    },
    /** Nearest living node of any of the given kinds to (x, y). */
    nearestNode(x, y, kinds) {
      let best = null;
      let bestD = Infinity;
      for (const n of nodes) {
        if (!n.alive || !kinds.includes(n.kind)) continue;
        const d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best;
    },
    nearestStructure(x, y, kind) {
      let best = null;
      let bestD = Infinity;
      for (const s of this.structures) {
        if (kind && s.kind !== kind) continue;
        const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      return best;
    },
  };
}

/** A dry spawn point on the sand near the shore. */
export function findSpawn(island) {
  const cx = (WORLD_TILES / 2) * TILE;
  for (let r = 4; r < WORLD_TILES / 2; r += 1) {
    const a = 0.6;
    const x = cx + Math.cos(a) * r * TILE;
    const y = (WORLD_TILES / 2) * TILE + Math.sin(a) * r * TILE;
    if (island.isWalkable(x, y)) return { x, y };
  }
  return { x: cx, y: (WORLD_TILES / 2) * TILE };
}

/**
 * Guarantee the first minute: plant a starter grove around the spawn point so the
 * first gather and first craft are seconds away, whatever the island rolled.
 * Nodes land on walkable ground, clear of each other and of the spawn itself.
 */
export function plantStarterGrove(island, spawn) {
  const plan = [
    { kind: NODE_TREE, dx: 95, dy: -55 },
    { kind: NODE_TREE, dx: -105, dy: -35 },
    { kind: NODE_TREE, dx: 40, dy: 115 },
    { kind: NODE_ROCK, dx: -70, dy: 95 },
    { kind: NODE_ROCK, dx: 135, dy: 45 },
    { kind: NODE_BUSH, dx: -45, dy: -105 },
    { kind: NODE_BUSH, dx: 110, dy: -110 },
  ];
  for (const spot of plan) {
    const x = spawn.x + spot.dx;
    const y = spawn.y + spot.dy;
    if (!island.isWalkable(x, y)) continue;
    const crowded = island.nodes.some((n) => n.alive && Math.hypot(n.x - x, n.y - y) < 55);
    if (crowded) continue;
    island.nodes.push({
      kind: spot.kind,
      x,
      y,
      hp: spot.kind === NODE_ROCK ? 3 : 2,
      maxHp: spot.kind === NODE_ROCK ? 3 : 2,
      sway: (x * 0.013 + y * 0.007) % (Math.PI * 2),
      alive: true,
      flash: 0,
    });
  }
}
