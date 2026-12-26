// Throwaway: renders the real panel and roster view against a fake DSH client.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(HERE, '..', 'client.js'), 'utf8');

// ---- a browser-ish global, just enough for the bundle ------------------
let factory;
globalThis.window = {
  __ModuleLoader__: { load: (definition) => { factory = definition.factory; } },
  matchMedia: () => ({ matches: false }),
  addEventListener: () => {},
  removeEventListener: () => {}
};
globalThis.document = {
  activeElement: null,
  body: {},
  documentElement: { setAttribute: () => {} },
  head: { appendChild: () => {} },
  createElement: () => ({ setAttribute: () => {}, remove: () => {}, textContent: '' })
};
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};

// ---- a tiny react: real hook order, real re-render on setState ---------
const instances = new Map();
let current;
let dirty = false;

function instance(path) {
  let held = instances.get(path);
  if (held === undefined) {
    held = { path, hooks: [], index: 0 };
    instances.set(path, held);
  }
  held.index = 0;
  current = held;
  return held;
}
function slot(init) {
  const held = current;
  const index = held.index;
  held.index += 1;
  if (index >= held.hooks.length) held.hooks[index] = { value: typeof init === 'function' ? init() : init };
  return held.hooks[index];
}
const react = {
  useState(init) {
    const held = slot(init);
    const path = current.path;
    return [held.value, (next) => {
      const value = typeof next === 'function' ? next(held.value) : next;
      if (value !== held.value) { held.value = value; dirty = true; }
    }];
  },
  useMemo(fn, deps) {
    const held = slot(undefined);
    const same = held.deps !== undefined && deps !== undefined && held.deps.length === deps.length
      && held.deps.every((value, index) => value === deps[index]);
    if (!same) { held.value = fn(); held.deps = deps; }
    return held.value;
  },
  useRef(init) { return slot({ current: init }); },
  useEffect() {},
  useSyncExternalStore(subscribe, getSnapshot) { return getSnapshot(); }
};
const runtime = {
  jsx: (type, props) => ({ type, props: props === undefined || props === null ? {} : props }),
  jsxs: (type, props) => ({ type, props: props === undefined || props === null ? {} : props })
};
const requireStub = (name) => {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return runtime;
  throw new Error(`unexpected require: ${name}`);
};
// Evaluate the real bundle: it registers itself through the module loader.
const vm = await import('node:vm');
vm.runInThisContext(source, { filename: 'client.js' });
const plugin = factory(requireStub);

// ---- render to HTML, collecting host elements --------------------------
let collected = [];
const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cssName = (name) => (name.startsWith('--') ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
function attrs(props) {
  const parts = [];
  for (const name of Object.keys(props)) {
    if (name === 'children') continue;
    const value = props[name];
    if (value === undefined || value === null || value === false) continue;
    if (typeof value === 'function') continue;
    // React's prop name for the HTML attribute.
    const attribute = name === 'className' ? 'class' : name;
    if (name === 'style' && typeof value === 'object') {
      const rules = Object.keys(value)
        .filter((key) => value[key] !== undefined && value[key] !== null)
        .map((key) => `${cssName(key)}:${value[key]}`);
      parts.push(`style="${escapeHtml(rules.join(';'))}"`);
      continue;
    }
    parts.push(`${attribute}="${escapeHtml(value === true ? 'true' : value)}"`);
  }
  return parts.length === 0 ? '' : ` ${parts.join(' ')}`;
}
function renderNode(node, path) {
  if (node === null || node === undefined || node === false || node === true) return '';
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(node);
  if (Array.isArray(node)) return node.map((child, index) => renderNode(child, `${path}.${index}`)).join('');
  if (typeof node.type === 'function') {
    instance(path);
    return renderNode(node.type(node.props), path);
  }
  collected.push({ type: node.type, props: node.props });
  const inner = renderNode(node.props.children, `${path}.c`);
  if (node.type === 'path' || node.type === 'circle') return `<${node.type}${attrs(node.props)}/>`;
  return `<${node.type}${attrs(node.props)}>${inner}</${node.type}>`;
}

// ---- the fake DSH client ----------------------------------------------
const captured = { panels: [], dictionaries: {} };
const translate = (ns, key, params) => {
  const dictionary = captured.dictionaries[ns];
  let text = dictionary !== undefined && dictionary.en[key] !== undefined ? dictionary.en[key] : key;
  if (params !== undefined) for (const name of Object.keys(params)) text = text.split(`{${name}}`).join(String(params[name]));
  return text;
};
const rootId = 'sess-root';
const liveIds = new Set([rootId, 'sess-research']);
const listWithTeam = {
  byId: {
    [rootId]: { title: 'lead-orchestrator', running: true },
    'sess-research': { title: 'team-research', running: true, origin: 'subagent', parentId: rootId },
    'sess-scout': { title: 'research-scout', running: false, origin: 'subagent', parentId: 'sess-research' },
    'sess-analyst': { title: 'research-analyst', running: false, origin: 'subagent', parentId: 'sess-research' },
    'team-qa': { title: 'team-qa', running: false, origin: 'subagent', parentId: rootId },
    'sess-tester': { title: 'qa-tester', running: false, origin: 'subagent', parentId: 'team-qa' }
  },
  projectionsBySession: {
    [rootId]: { values: {
      subagentCatalog: [
        { id: 'sess-research', mode: 'continuable', name: 'team-research' },
        { id: 'team-qa', mode: 'continuable', name: 'team-qa' }
      ],
      agentTeam: { enabled: true, tasks: [{ id: 'task-1', subject: 'Cite the sources', status: 'in_progress', ownerId: 'sess-research', ownerName: 'team-research' }] },
      subagentTiming: { settledMs: 4000, active: { since: 1000, through: 2000 } },
      subagent: { mode: 'continuable', label: 'team-research' }
    } },
    'sess-research': { values: {
      subagentCatalog: [
        { id: 'sess-scout', mode: 'continuable', name: 'research-scout' },
        { id: 'sess-analyst', mode: 'continuable', name: 'research-analyst' }
      ],
      subagentTiming: { settledMs: 1000, active: { since: 500, through: 900 } }
    } },
    'team-qa': { values: { subagentCatalog: [{ id: 'sess-tester', mode: 'continuable', name: 'qa-tester' }] } }
  }
};
const listWithoutTeam = { byId: { [rootId]: { title: 'lead-orchestrator', running: false } }, projectionsBySession: { [rootId]: { values: {} } } };

let list = listWithTeam;
const ctx = {
  locale: {
    bind: (ns) => (key, params) => translate(ns, key, params),
    register: (ns, dictionaries) => { captured.dictionaries[ns] = dictionaries; captured.ns = ns; return () => {}; },
    getSnapshot: () => ({ revision: 1 }),
    subscribe: () => () => {}
  },
  effect: (fn) => { fn(); return () => {}; },
  slots: {
    inject: (name, cb) => cb(),
    register: (spec, component) => { captured.panels.push({ spec, component }); return () => {}; }
  },
  sidebarRightTabs: { register: () => () => {} },
  sessions: { list: { getSnapshot: () => list, subscribe: () => () => {} } },
  uiSession: { sessionStatus: { getSnapshot: () => ({ get: (id) => (liveIds.has(id) ? { running: true } : undefined) }), subscribe: () => () => {} } },
  uiWorkspace: { openSession: () => {} },
  sidebarRight: { mounted: { getSnapshot: () => rootId, subscribe: () => () => {} }, openTab: () => {} },
  inject: () => {}
};
plugin.apply(ctx);

const panel = captured.panels[0].component;
const injected = captured.panels[0].spec.inject(rootId);
// The host binds the panel's `t` to the namespace the slot registration names.
const t = (key, params) => translate(captured.ns, key, params);
const element = runtime.jsx(panel, { ...injected, t }, null);

function render() {
  collected = [];
  dirty = false;
  return renderNode(element, '');
}
const count = (html, needle) => html.split(needle).length - 1;

const report = [];
const say = (line) => report.push(line);
const check = (name, ok, detail) => say(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === undefined ? '' : ` — ${detail}`}`);

// Tree view, then click the third tab.
const treeHtml = render();
const tabs = collected.filter((entry) => entry.type === 'button' && entry.props.className === 'dsh-tf-view');
check('the switcher has three tabs', tabs.length === 3, tabs.map((tab) => tab.props.children).join(', '));
const rosterTab = tabs.find((tab) => tab.props.children === 'Roster');
check('the third tab is the roster', rosterTab !== undefined, '');
rosterTab.props.onClick();
check('clicking it re-renders', dirty === true, '');
const rosterHtml = render();

check('roster renders 19 cards', count(rosterHtml, 'class="dsh-tf-rcard"') === 19, String(count(rosterHtml, 'class="dsh-tf-rcard"')));
check('one master card', count(rosterHtml, 'data-kind="master"') === 1, '');
check('six lead cards', count(rosterHtml, 'data-kind="lead"') === 6, '');
check('twelve member cards', count(rosterHtml, 'data-kind="member"') === 12, '');
check('six team groups', count(rosterHtml, 'class="dsh-tf-rteam"') === 6, '');
check('six nested member lists', count(rosterHtml, 'class="dsh-tf-rmembers"') === 6, '');
check('19 avatars', count(rosterHtml, 'class="dsh-tf-avatar"') === 19, String(count(rosterHtml, 'class="dsh-tf-avatar"')));
check('every avatar glyph is aria-hidden', count(rosterHtml, 'class="dsh-tf-avatarglyph" aria-hidden="true"') === 19, '');
check('every avatar tile carries an rgba tint', count(rosterHtml, 'background:rgba(') === 19, String(count(rosterHtml, 'background:rgba(')));
check('every avatar tile carries a higher-alpha edge', count(rosterHtml, 'border-color:rgba(') === 19, '');
check('every team group carries one accent', count(rosterHtml, '--dsh-tf-team:rgba(') === 19, String(count(rosterHtml, '--dsh-tf-team:rgba(')));
check('no roster card is a button', count(rosterHtml, '<button class="dsh-tf-rcard"') === 0, '');
check('the roster header counts teams and members', rosterHtml.includes('6 teams · 12 members'), '');
check('the roster header counts the live agents', rosterHtml.includes('2 live now'), rosterHtml.match(/\d+ live now/)?.[0]);
check('live agents carry the diagram status treatment', count(rosterHtml, 'class="dsh-tf-rlive"') === 2, String(count(rosterHtml, 'class="dsh-tf-rlive"')));
check('a running roster card shows the running status', rosterHtml.includes('data-status="running"'), '');
check('vibe lines are rendered', count(rosterHtml, 'class="dsh-tf-rvibe"') === 19, '');
check('tools summaries are rendered', count(rosterHtml, 'class="dsh-tf-rtools"') === 19, '');
check('leads and the master name their spawns', count(rosterHtml, 'class="dsh-tf-rspawns"') === 7, String(count(rosterHtml, 'class="dsh-tf-rspawns"')));
check('the roster card entrance is staggered inline', rosterHtml.includes('animation-delay:40ms'), '');
check('members are indented under their lead', rosterHtml.includes('<ul class="dsh-tf-rmembers">'), '');

// The same view with no team at all: the roster is a reference surface.
list = listWithoutTeam;
instances.clear();
const emptyHtml = render();
check('with no team the empty notice still renders', emptyHtml.includes('dsh-tf-empty'), '');
const emptyRosterTab = collected.filter((entry) => entry.type === 'button' && entry.props.className === 'dsh-tf-view').find((tab) => tab.props.children === 'Roster');
emptyRosterTab.props.onClick();
const emptyRosterHtml = render();
check('with no team the roster still renders all 19 cards', count(emptyRosterHtml, 'class="dsh-tf-rcard"') === 19, String(count(emptyRosterHtml, 'class="dsh-tf-rcard"')));
check('with nothing live the roster shows no live badge', count(emptyRosterHtml, 'class="dsh-tf-rlive"') === 0, '');
check('with nothing live the header reads 0 live', emptyRosterHtml.includes('0 live now'), '');
check('the tree view is untouched by the roster work', treeHtml.includes('dsh-tf-tree') && count(treeHtml, 'class="dsh-tf-view"') === 3, '');

process.stdout.write(report.join('\n') + '\n');
const failed = report.filter((line) => line.startsWith('FAIL'));
process.stdout.write(`\n${report.length - failed.length}/${report.length} render checks passed\n`);
process.exit(failed.length === 0 ? 0 : 1);
