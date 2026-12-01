// Ember Isle — what the player can make. Every recipe is a small trade: spend the
// common stuff to answer a danger. Gathering leads to crafting, crafting answers
// the night. The panel is a plain list the mouse clicks.
import { playerHas, playerTake } from './player.js';

export const ITEM_INFO = {
  wood: { name: 'Wood', icon: '🪵', desc: 'Logs and branches. Fuel and building.' },
  stone: { name: 'Stone', icon: '🪨', desc: 'Hard grey stone. Tools and fire rings.' },
  fiber: { name: 'Fiber', icon: '🌿', desc: 'Tough plant fiber. Cord, torches, signal.' },
  berry: { name: 'Berries', icon: '🫐', desc: 'Sweet island berries. Eat to restore hunger. Click to eat.' },
  meat: { name: 'Raw Meat', icon: '🍖', desc: 'Wolf meat. Eat raw if desperate, or cook it at a fire.' },
  cooked: { name: 'Cooked Meat', icon: '🍗', desc: 'Roasted over a campfire. Filling and safe.' },
};

export const TOOL_INFO = {
  axe: { name: 'Stone Axe', icon: '🪓', desc: 'Chops trees twice as fast.' },
  spear: { name: 'Spear', icon: '🔱', desc: 'Hits wolves much harder.' },
  torch: { name: 'Torch', icon: '🔥', desc: 'Carry light through the night.' },
};

export const RECIPES = [
  {
    id: 'axe',
    name: 'Stone Axe',
    icon: '🪓',
    cost: { wood: 2, stone: 2 },
    desc: 'Chop trees twice as fast.',
    canCraft: (player) => !player.tools.axe,
  },
  {
    id: 'torch',
    name: 'Torch',
    icon: '🔥',
    cost: { wood: 1, fiber: 1 },
    desc: 'Light to carry through the night.',
    canCraft: (player) => !player.tools.torch,
  },
  {
    id: 'spear',
    name: 'Spear',
    icon: '🔱',
    cost: { wood: 2, stone: 1, fiber: 1 },
    desc: 'A real weapon against wolves.',
    canCraft: (player) => !player.tools.spear,
  },
  {
    id: 'campfire',
    name: 'Campfire',
    icon: '🔥',
    cost: { wood: 5, stone: 3 },
    desc: 'Warmth, light and a place to cook. Wolves keep their distance.',
    canCraft: () => true,
    place: 'campfire',
  },
  {
    id: 'cooked',
    name: 'Cook Meat',
    icon: '🍗',
    cost: { meat: 1 },
    desc: 'Roast meat at a campfire. Needs a lit fire nearby.',
    canCraft: (player, nearFire) => player.items.meat > 0 && nearFire,
  },
  {
    id: 'shelter',
    name: 'Shelter',
    icon: '⛺',
    cost: { wood: 8, fiber: 4 },
    desc: 'Sleep until dawn and heal. Built beside you.',
    canCraft: () => true,
    place: 'shelter',
  },
  {
    id: 'signal',
    name: 'Signal Fire',
    icon: '📣',
    cost: { wood: 10, fiber: 5 },
    desc: 'A tall pyre. Light it and a passing ship sees you — you win.',
    canCraft: () => true,
    place: 'signal',
  },
];

export function recipeAffordable(player, recipe, nearFire) {
  if (recipe.canCraft && !recipe.canCraft(player, nearFire)) return false;
  for (const [item, count] of Object.entries(recipe.cost)) {
    if (!playerHas(player, item, count)) return false;
  }
  return true;
}

/** Spend the cost and apply the recipe. Returns the placed structure kind, or null. */
export function craftRecipe(player, recipe) {
  for (const [item, count] of Object.entries(recipe.cost)) playerTake(player, item, count);
  if (recipe.id === 'axe') player.tools.axe = true;
  else if (recipe.id === 'spear') player.tools.spear = true;
  else if (recipe.id === 'torch') player.tools.torch = true;
  else if (recipe.id === 'cooked') {
    player.items.cooked = (player.items.cooked ?? 0) + 1;
  }
  return recipe.place ?? null;
}
