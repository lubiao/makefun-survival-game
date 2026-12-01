// Ember Isle — tuning constants. One place holds every number the game balances on,
// so a balance change never means hunting through the simulation.
export const TILE = 32;
export const WORLD_TILES = 64;
export const WORLD_PX = WORLD_TILES * TILE;

export const DAY_SECONDS = 80;
export const NIGHT_SECONDS = 60;
export const CYCLE_SECONDS = DAY_SECONDS + NIGHT_SECONDS;

export const PLAYER_SPEED = 205;
export const PLAYER_RADIUS = 13;
export const PLAYER_MAX_HEALTH = 100;
export const PLAYER_MAX_HUNGER = 100;
export const PLAYER_MAX_WARMTH = 100;
export const HUNGER_DRAIN_PER_SECOND = 100 / 300;
export const WARMTH_DRAIN_NIGHT = 100 / 260;
export const WARMTH_DRAIN_RAIN = 100 / 320;
export const STARVE_DAMAGE_PER_SECOND = 4;
export const FREEZE_DAMAGE_PER_SECOND = 3;

export const CHOP_SECONDS = 0.55;
export const MINE_SECONDS = 0.7;
export const PICK_SECONDS = 0.35;
export const ATTACK_SECONDS = 0.35;
export const ATTACK_RANGE = 66;
export const GATHER_RANGE = 80;

export const WOLF_SPEED = 128;
export const WOLF_HEALTH = 26;
export const WOLF_BITE_DAMAGE = 9;
export const WOLF_BITE_SECONDS = 1.1;
export const WOLVES_PER_NIGHT_BASE = 2;
export const WOLF_SPAWN_INTERVAL = 6;

export const FIRE_LIGHT_RADIUS = 235;
export const TORCH_LIGHT_RADIUS = 150;
export const PLAYER_LIGHT_RADIUS = 95;
export const SIGNAL_BUILD_SECONDS = 4;

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 800;

export const COLORS = {
  waterDeep: '#14425e',
  water: '#1d6a8a',
  waterShallow: '#2e8fae',
  sand: '#d9c27a',
  grass: '#5d9b4a',
  grassDark: '#4c8340',
  grassLight: '#6fae57',
  forestFloor: '#3f7038',
  treeTrunk: '#6b4a2f',
  treeLeaf: '#2f7a33',
  treeLeafLight: '#4da34d',
  rock: '#8a8f96',
  rockDark: '#6e737a',
  berryBush: '#3a6b2f',
  berry: '#d9385e',
  fire: '#ff9a2e',
  fireCore: '#ffd94d',
  playerSkin: '#e8b98a',
  playerShirt: '#c65a3c',
  playerPants: '#3d5a80',
  wolf: '#7a7468',
  wolfDark: '#57524a',
  hudBack: 'rgba(12, 18, 14, 0.72)',
  hudText: '#f2ead8',
  hudAccent: '#ffcf5c',
};
