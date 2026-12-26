#!/usr/bin/env node
/**
 * Checks that the roster embedded in client.js is still roster.json.
 *
 * A client bundle cannot read files at runtime, so the roster is duplicated
 * into client.js as the ROSTER constant, with the palette held once in
 * rosterPalette. This script parses those constants back out of the source and
 * deep-compares them with the canonical roster.json — values, key order and
 * array order — so a drift cannot ship silently.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..');
const source = readFileSync(join(root, 'client.js'), 'utf8');
const roster = JSON.parse(readFileSync(join(root, 'roster.json'), 'utf8'));

const failures = [];
const fail = (message) => failures.push(message);

/**
 * The text of one object literal: everything from the `{` that follows
 * `anchor` to its matching `}`. Braces and quotes inside strings are ignored,
 * so a value containing either is safe.
 */
function objectLiteral(text, anchor) {
  const at = text.indexOf(anchor);
  if (at === -1) return undefined;
  const start = text.indexOf('{', at + anchor.length);
  if (start === -1) return undefined;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') inString = true;
    else if (character === '{') depth += 1;
    else if (character === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return undefined;
}

/** The first path at which two JSON values disagree, for a readable failure. */
function firstDifference(found, expected, path = '$') {
  if (JSON.stringify(found) === JSON.stringify(expected)) return path;
  if (found === null || expected === null) return `${path} (embedded ${JSON.stringify(found)}, roster.json ${JSON.stringify(expected)})`;
  if (typeof found !== 'object' || typeof expected !== 'object') {
    return `${path} (embedded ${JSON.stringify(found)}, roster.json ${JSON.stringify(expected)})`;
  }
  if (Array.isArray(found) !== Array.isArray(expected)) return `${path} (array vs object)`;
  if (Array.isArray(found)) {
    if (found.length !== expected.length) {
      return `${path}.length (embedded ${found.length}, roster.json ${expected.length})`;
    }
    for (let index = 0; index < found.length; index += 1) {
      if (JSON.stringify(found[index]) !== JSON.stringify(expected[index])) {
        return firstDifference(found[index], expected[index], `${path}[${index}]`);
      }
    }
    return path;
  }
  const keys = [...new Set([...Object.keys(found), ...Object.keys(expected)])];
  for (const key of keys) {
    if (!(key in found)) return `${path}.${key} (missing from client.js)`;
    if (!(key in expected)) return `${path}.${key} (not in roster.json)`;
    if (JSON.stringify(found[key]) !== JSON.stringify(expected[key])) {
      return firstDifference(found[key], expected[key], `${path}.${key}`);
    }
  }
  return path;
}

const paletteText = objectLiteral(source, 'var rosterPalette=');
const rosterText = objectLiteral(source, 'var ROSTER=');

if (paletteText === undefined) fail('client.js: no `var rosterPalette={...}` literal found');
if (rosterText === undefined) fail('client.js: no `var ROSTER={...}` literal found');

if (paletteText !== undefined && rosterText !== undefined) {
  // The palette is held once, in rosterPalette, so that the only literal
  // colours in the file live in exactly one place.
  if (rosterText.includes('#')) fail('client.js: ROSTER carries a literal colour; it must reference rosterPalette');

  let palette;
  let embedded;
  try {
    palette = JSON.parse(paletteText);
  } catch (error) {
    fail(`client.js: rosterPalette is not valid JSON (${error.message})`);
  }
  if (palette !== undefined) {
    const resolved = rosterText.replace('"palette": rosterPalette', `"palette": ${JSON.stringify(palette)}`);
    if (resolved === rosterText) fail('client.js: ROSTER does not reference rosterPalette for its palette');
    try {
      embedded = JSON.parse(resolved);
    } catch (error) {
      fail(`client.js: ROSTER is not valid JSON once its palette is resolved (${error.message})`);
    }
  }
  if (embedded !== undefined) {
    const canonical = { palette: roster.palette, agents: roster.agents };
    if (JSON.stringify(embedded) !== JSON.stringify(canonical)) {
      fail(`client.js: ROSTER has drifted from roster.json at ${firstDifference(embedded, canonical)}`);
    }
  }
}

if (failures.length) {
  for (const message of failures) console.error(`FAIL  ${message}`);
  console.error(`\n${failures.length} roster sync check(s) failed.`);
  process.exit(1);
}

console.log(`OK — ROSTER in client.js matches roster.json: ${roster.agents.length} agents, ${Object.keys(roster.palette).length} palette entries.`);
