// main.ts — Ember Isle dossier entrypoint (make.fun program/v1).
// Reads the built game from ./game and ./screenshots, then writes ./dossier.json
// with the platform's buildDossier helper. Run from the repo root with Node 22:
//   node main.ts
// No flags, no build, no install: erasable TypeScript, standard library only.
import { writeFileSync } from 'node:fs';
import { buildDossier } from './vendor/makefun-game.ts';

const dossier = buildDossier('.', {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});

writeFileSync('./dossier.json', dossier);
console.log('dossier written:', dossier.length, 'bytes');
