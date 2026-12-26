#!/usr/bin/env node
/**
 * Checks roster.json against cordis.patch.yml.
 *
 * The roster metadata drives the UI, so a drift between it and the presets would
 * produce a card for an agent that does not exist, or an agent with no card.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const root = join(HERE, '..');
const roster = JSON.parse(readFileSync(join(root, 'roster.json'), 'utf8'));
const patch = readFileSync(join(root, 'cordis.patch.yml'), 'utf8').replace(/\r\n/g, '\n');

const failures = [];
const fail = (m) => failures.push(m);

// Preset ids straight from the patch.
const presetIds = [...patch.matchAll(/^\s{4}- id: (preset-[a-z0-9-]+)$/gm)].map((m) => m[1].slice('preset-'.length));

const agents = roster.agents ?? [];
const rosterIds = agents.map((a) => a.id);

if (agents.length === 0) fail('roster.json has no agents');
if (agents.length !== presetIds.length) {
  fail(`roster has ${agents.length} agents but the patch has ${presetIds.length} presets`);
}

for (const id of new Set(rosterIds)) {
  if (rosterIds.filter((x) => x === id).length > 1) fail(`duplicate roster id: ${id}`);
}

for (const id of rosterIds) {
  if (!presetIds.includes(id)) fail(`roster lists "${id}", which is not a preset in cordis.patch.yml`);
}
for (const id of presetIds) {
  if (!rosterIds.includes(id)) fail(`preset "${id}" has no roster entry, so it would render without a card`);
}

// Exactly one master, six leads, and the rest members.
const masters = agents.filter((a) => a.kind === 'master');
const leads = agents.filter((a) => a.kind === 'lead');
const members = agents.filter((a) => a.kind === 'member');
if (masters.length !== 1) fail(`expected exactly one master, found ${masters.length}`);
if (leads.length !== 6) fail(`expected six leads, found ${leads.length}`);
if (members.length !== 12) fail(`expected twelve members, found ${members.length}`);

// Every entry needs the fields the UI renders.
for (const agent of agents) {
  if (!agent.emoji) fail(`${agent.id}: no emoji`);
  if (!agent.color) fail(`${agent.id}: no colour`);
  if (!(agent.color in roster.palette)) fail(`${agent.id}: colour "${agent.color}" is not in the palette`);
  if (!agent.vibe) fail(`${agent.id}: no vibe line`);
  if (!agent.tools) fail(`${agent.id}: no tools summary`);
  if (agent.kind !== 'member' && !Array.isArray(agent.spawns)) fail(`${agent.id}: a ${agent.kind} must list what it spawns`);
  if (agent.kind === 'member' && agent.spawns !== undefined) fail(`${agent.id}: a member must not list spawns`);
}

// A member's colour must match its team's colour, or the hierarchy will not read.
const leadColor = new Map(leads.map((l) => [l.team, l.color]));
for (const member of members) {
  const expected = leadColor.get(member.team);
  if (expected === undefined) fail(`${member.id}: team "${member.team}" has no lead`);
  else if (member.color !== expected) {
    fail(`${member.id}: colour "${member.color}" should match its team lead's "${expected}"`);
  }
}

// Emoji should be unique, or two roles become indistinguishable at a glance.
const seen = new Map();
for (const agent of agents) {
  if (seen.has(agent.emoji)) fail(`${agent.id}: emoji ${agent.emoji} is already used by ${seen.get(agent.emoji)}`);
  seen.set(agent.emoji, agent.id);
}

// Every lead's spawns must name real members of its own team.
for (const lead of leads) {
  for (const child of lead.spawns ?? []) {
    const target = agents.find((a) => a.id === child);
    if (!target) fail(`${lead.id}: spawns "${child}", which is not a roster entry`);
    else if (target.kind !== 'member') fail(`${lead.id}: spawns "${child}", which is a ${target.kind}`);
    else if (target.team !== lead.team) fail(`${lead.id}: spawns "${child}", which belongs to team "${target.team}"`);
  }
}

// The master spawns every lead and nothing else.
const master = masters[0];
if (master) {
  const expected = leads.map((l) => l.id).sort();
  const actual = [...(master.spawns ?? [])].sort();
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    fail(`master must spawn exactly the six leads; expected [${expected}] but got [${actual}]`);
  }
}

if (failures.length) {
  for (const message of failures) console.error(`FAIL  ${message}`);
  console.error(`\n${failures.length} roster check(s) failed.`);
  process.exit(1);
}
console.log(`OK — roster matches ${presetIds.length} presets: 1 master, ${leads.length} leads, ${members.length} members.`);
