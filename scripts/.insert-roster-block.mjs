// Throwaway: insert the generated roster block into client.js after panelSeq.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..');
const clientPath = join(root, 'client.js');
const source = readFileSync(clientPath, 'utf8');
const roster = JSON.parse(readFileSync(join(root, 'roster.json'), 'utf8'));

const eol = source.includes('\r\n') ? '\r\n' : '\n';
const paletteText = JSON.stringify(roster.palette, null, 2);
const rosterText = JSON.stringify({ palette: null, agents: roster.agents }, null, 2)
  .replace('"palette": null', '"palette": rosterPalette');

const block = [
  '/**',
  ' * The one place a literal colour value is allowed.',
  ' *',
  " * The roster's palette. It is data rather than styling, but the avatar has to",
  ' * resolve each entry to rgba() in JavaScript, because `color-mix()` is not',
  ' * guaranteed in every engine that can load this bundle.',
  ' * `scripts/sync-roster.mjs` checks these values against `roster.json`.',
  ' */',
  `var rosterPalette=${paletteText};`,
  '',
  '/**',
  ' * The shipped roster: the master, the six team leads and their twelve members.',
  ' *',
  ' * The canonical copy is `roster.json`; this is its embedded twin, because a',
  ' * client bundle cannot read files at runtime. `scripts/sync-roster.mjs`',
  ' * parses this constant back out of `client.js` and fails if the two disagree.',
  ' */',
  `var ROSTER=${rosterText};`,
].join('\n').replace(/\n/g, eol);

const anchor = 'var panelSeq=0;';
const hits = source.split(anchor).length - 1;
if (hits !== 1) throw new Error(`anchor occurs ${hits} times, expected 1`);
if (source.includes('var ROSTER=')) throw new Error('ROSTER already present');

const next = source.replace(anchor, `${anchor}${eol}${eol}${block}`);
writeFileSync(clientPath, next, 'utf8');
process.stdout.write(`inserted ${block.split(eol).length} lines; file is now ${next.split(eol).length} lines\n`);
