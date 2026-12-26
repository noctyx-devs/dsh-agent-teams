// Throwaway generator: prints the rosterPalette + ROSTER block for client.js.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const roster = JSON.parse(readFileSync(join(HERE, '..', 'roster.json'), 'utf8'));

const paletteText = JSON.stringify(roster.palette, null, 2);
const rosterText = JSON.stringify({ palette: null, agents: roster.agents }, null, 2)
  .replace('"palette": null', '"palette": rosterPalette');

process.stdout.write(
  `/**
 * The one place a literal colour value is allowed.
 *
 * The roster's palette, in CSS-token terms it is still data rather than
 * styling: the avatar resolves each entry to rgba() in JavaScript, because
 * \`color-mix()\` is not guaranteed in every engine that can load this bundle.
 * \`scripts/sync-roster.mjs\` checks these values against \`roster.json\`.
 */
var rosterPalette=${paletteText};

/**
 * The shipped roster: the master, the six team leads and their twelve members.
 *
 * The canonical copy is \`roster.json\`; this is its embedded twin, because a
 * client bundle cannot read files at runtime. \`scripts/sync-roster.mjs\`
 * parses this constant back out of \`client.js\` and fails the build if the
 * two ever disagree.
 */
var ROSTER=${rosterText};
`
);
