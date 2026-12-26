// Throwaway verifier for the roster work. Deleted after the run.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..');
const source = readFileSync(join(root, 'client.js'), 'utf8');
const backup = readFileSync(process.env.TEMP + '/client.js.roster-backup', 'utf8');

const out = [];
const say = (line) => out.push(line);
const check = (name, ok, detail) => say(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : ' — ' + detail}`);

/** Text from `start` (an opening delimiter) to its matching close. */
function balanced(text, start, open, close) {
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
    else if (character === open) depth += 1;
    else if (character === close) {
      depth -= 1;
      if (depth === 0) return { start, end: index };
    }
  }
  return undefined;
}

// ---- 1. envelope -------------------------------------------------------
const lines = source.split('\n');
check('envelope opens with the module loader',
  lines[0].startsWith('window.__ModuleLoader__.load({id:`@noctyx-devs/dsh-agent-teams`,factory:require=>{var module={exports:{}};var exports=module.exports;'),
  JSON.stringify(lines[0].slice(0, 60)));
check('envelope closes with }});', lines[lines.length - 2] === '}});' && lines[lines.length - 1] === '', JSON.stringify(lines.slice(-2)));
check('exactly one factory:', (source.match(/factory:/g) || []).length === 1, String((source.match(/factory:/g) || []).length));
const requires = [...source.matchAll(/require\("([^"]+)"\)/g)].map((m) => m[1]);
check('requires only react and react/jsx-runtime',
  requires.length === 2 && requires[0] === 'react' && requires[1] === 'react/jsx-runtime', requires.join(', '));
check('no top-level export', !/^\s*export\s/m.test(source), '');
check('no import statements', !/^\s*import\s/m.test(source), '');

// ---- 2. frozen functions unchanged ------------------------------------
const frozen = ['buildModel', 'createSource', 'createActivityStore', 'resolveRootId', 'findParentId', 'entryName',
  'roleLabelOf', 'activityLine', 'taskView', 'ownerMatches', 'activityDuration', 'formatDuration', 'asArray',
  'valuesOf', 'rankOf', 'layoutOf', 'elbowPath', 'measureEdges'];

function functionSource(text, name) {
  const at = text.indexOf(`function ${name}(`);
  if (at === -1) return undefined;
  let depth = 0;
  let index = text.indexOf('(', at);
  for (; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const body = text.indexOf('{', index);
  const span = balanced(text, body, '{', '}');
  return span === undefined ? undefined : text.slice(at, span.end + 1);
}

const changed = [];
const missing = [];
for (const name of frozen) {
  const before = functionSource(backup, name);
  const after = functionSource(source, name);
  if (after === undefined) missing.push(name);
  else if (before !== after) changed.push(name);
}
check('all 18 frozen functions still present', missing.length === 0, missing.join(', ') || 'all found');
check('all 18 frozen functions byte-identical to the pre-edit file', changed.length === 0, changed.join(', ') || 'unchanged');

// ---- 3. motion guard ---------------------------------------------------
const cssStart = source.indexOf('var CSS=`') + 'var CSS=`'.length;
const cssEnd = source.indexOf('`;', cssStart);
const css = source.slice(cssStart, cssEnd);
// Comments are prose: "every @keyframes lives inside the guard" is not a rule.
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));
const guardAt = cssCode.indexOf('@media (prefers-reduced-motion: no-preference){');
const guardSpan = balanced(cssCode, cssCode.indexOf('{', guardAt), '{', '}');
const inside = (index) => index > guardAt && index < guardSpan.end;

const keyframes = [...cssCode.matchAll(/@keyframes\s+([a-zA-Z0-9-]+)/g)].map((m) => ({ name: m[1], index: m.index }));
const animations = [...cssCode.matchAll(/(?:^|[^-])\b(animation|transition):/g)].map((m) => ({ name: m[1], index: m.index }));
say('');
say(`motion guard spans CSS offsets ${guardAt}..${guardSpan.end} of ${css.length}`);
say(`@keyframes inside the guard: ${keyframes.filter((k) => inside(k.index)).length} of ${keyframes.length}`);
for (const keyframe of keyframes) say(`  ${inside(keyframe.index) ? 'inside ' : 'OUTSIDE'}  @keyframes ${keyframe.name}`);
say(`animation:/transition: rules inside the guard: ${animations.filter((a) => inside(a.index)).length} of ${animations.length}`);
for (const animation of animations) say(`  ${inside(animation.index) ? 'inside ' : 'OUTSIDE'}  ${animation.name}:`);
check('every @keyframes is inside the reduced-motion guard', keyframes.every((k) => inside(k.index)), `${keyframes.length} keyframes`);
check('every animation:/transition: rule is inside the guard', animations.every((a) => inside(a.index)), `${animations.length} rules`);
check('CSS braces balance', balanced(cssCode, cssCode.indexOf('{'), '{', '}') !== undefined && (cssCode.match(/\{/g) || []).length === (cssCode.match(/\}/g) || []).length,
  `${(cssCode.match(/\{/g) || []).length} open / ${(cssCode.match(/\}/g) || []).length} close`);

// ---- 4. hex literals ---------------------------------------------------
const paletteAt = source.indexOf('var rosterPalette=');
const paletteSpan = balanced(source, source.indexOf('{', paletteAt), '{', '}');
const hexes = [...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => ({ text: m[0], index: m.index }));
const outside = hexes.filter((h) => h.index < paletteSpan.start || h.index > paletteSpan.end);
check('no literal hex outside rosterPalette', outside.length === 0, outside.map((h) => `${h.text}@${h.index}`).join(', ') || `${hexes.length} hex values, all in rosterPalette`);
check('rosterPalette holds the 7 palette colours', hexes.length === 7, hexes.map((h) => h.text).join(' '));

// ---- 5. the new surface ------------------------------------------------
for (const needle of ['var ROSTER=', 'var rosterPalette=', 'var VIEW_ROSTER="roster"', 'function RosterAvatar(',
  'function RosterCard(', 'function RosterView(', 'function hexToRgba(', 'function rosterGroups(', 'function rosterLiveOf(']) {
  check(`present: ${needle}`, source.includes(needle), '');
}
const dictionaryKeys = (block) => [...block.matchAll(/"([a-z][a-zA-Z0-9.]*)":/g)].map((m) => m[1]).sort();
const enBlock = source.slice(source.indexOf('var en={'), source.indexOf('var zh={'));
const zhBlock = source.slice(source.indexOf('var zh={'), source.indexOf('/* ------------------------------------------------------------------ *\n * Snapshot helpers'));
const enKeys = dictionaryKeys(enBlock);
const zhKeys = dictionaryKeys(zhBlock);
check('en and zh dictionaries are keyed identically', JSON.stringify(enKeys) === JSON.stringify(zhKeys),
  enKeys.length === zhKeys.length ? `${enKeys.length} keys each` : `en ${enKeys.length}, zh ${zhKeys.length}`);
// A standalone `t("...")` only: `setAttribute("` and `createElement("` end in t(.
const usedKeys = new Set([...source.matchAll(/(?<![A-Za-z0-9_$])t\("([a-zA-Z0-9.]+)"/g)].map((m) => m[1]));
// Keys built by concatenation (`t("status."+x)`) are checked by their base.
const dynamicBases = [...new Set([...source.matchAll(/(?<![A-Za-z0-9_$])t\("([a-zA-Z0-9.]+)"\+/g)].map((m) => m[1]))];
for (const base of dynamicBases) {
  const family = enKeys.filter((key) => key.startsWith(base));
  check(`dynamic key family "${base}*" resolves`, family.length > 0, family.join(', '));
}
// A key ending in "." is a concatenation prefix, covered by the family checks.
const missingKeys = [...usedKeys].filter((key) => !enKeys.includes(key) && !key.endsWith('.'));
check('every literal t("...") key exists in en', missingKeys.length === 0, missingKeys.join(', ') || `${usedKeys.size} literal keys resolve`);

process.stdout.write(out.join('\n') + '\n');
