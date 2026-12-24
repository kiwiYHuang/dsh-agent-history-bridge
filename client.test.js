import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('./client.js', import.meta.url), 'utf8');

function mountPanel() {
  const hooks = [];
  let cursor = 0, Panel, tree, effects;
  const states = [];
  const opened = [];
  const requests = [];
  let refreshes = 0;
  const react = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useSyncExternalStore() {},
    useRef(initial) { return hooks[cursor++] ??= { current: initial }; },
    useMemo(fn) { return fn(); },
    useState(initial) {
      const slot = cursor++;
      if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
      return [states[slot], value => { states[slot] = typeof value === 'function' ? value(states[slot]) : value; }];
    },
    useEffect(fn, deps) {
      const slot = cursor++;
      const old = hooks[slot];
      if (old && deps.every((v, i) => Object.is(v, old.deps[i]))) return;
      const effect = hooks[slot] = { deps, cleanup: old?.cleanup };
      effects.push(() => { effect.cleanup?.(); effect.cleanup = fn(); });
    },
  };
  const catalog = {
    generation: 'gen', maxBatch: 500, workspaces: [{ id: 'target', title: 'Project', path: '/project' }],
    sources: [{ id: 'workbuddy', name: 'WorkBuddy', count: 2, status: 'ready' }],
    tasks: ['one', 'two'].map(id => ({ id, title: id, group: 'Source group', groupKey: 'group', source: 'workbuddy', cwd: '/source' })),
  };
  const context = {
    locale: { register() {}, bind: () => key => key, subscribe() {}, getSnapshot() {} },
    effect(fn) { fn(); },
    slots: { inject(_name, fn) { fn(); }, register(props, factory) { if (props.name === 'main') Panel = factory; } },
    sessions: {
      async refresh() { refreshes++; },
      list: { getSnapshot: () => ({ byId: refreshes >= 2 ? { copy: {} } : {} }) },
    },
    uiWorkspace: { openSession(id) { opened.push(id); } },
  };
  runInNewContext(source, {
    window: { __ModuleLoader__: { load(module) { module.factory(() => react).apply(context); } } },
    document: { baseURI: 'http://127.0.0.1/' }, URL, AbortController,
    async fetch(_url, init) {
      const payload = JSON.parse(init.body);
      requests.push(payload);
      const data = payload.action === 'scan' ? catalog : payload.action === 'merge-targets' ? { sessions: [{ id: 'original', title: '422' }, { id: 'second-peer', title: '422' }] } : payload.action === 'merge-existing' ? {
        items: [{ id: 'original', status: 'merged', title: '422 (deduplicated)', sessionId: 'copy', duplicatesRemoved: 2, truncated: true }],
      } : {
        items: payload.ids.map(id => ({ id, status: 'merged', title: '422 (merged)', sessionId: 'copy' })),
      };
      return Response.json(data);
    },
  });
  function render() {
    cursor = 0; effects = [];
    tree = Panel();
    effects.forEach(fn => fn());
  }
  function nodes(match) {
    const result = [];
    function walk(node) {
      if (!node) return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node === 'object' && match(node)) result.push(node);
      if (node.children) walk(node.children);
    }
    walk(tree);
    return result;
  }
  return { render, nodes, opened, requests, refreshes: () => refreshes };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('selected merge sends the exact target, refreshes the session list, and opens one result', async () => {
  const ui = mountPanel();
  ui.render(); await settle(); ui.render();
  const group = ui.nodes(n => n.props.type === 'checkbox')[0];
  // The fake renderer does not execute TriCheck, so select via its component props.
  const toggle = group ?? ui.nodes(n => n.props.onChange && n.props.label === 'groupCheck')[0];
  assert.ok(toggle, 'workgroup checkbox is rendered');
  toggle.props.onChange({ target: { checked: true } });
  ui.nodes(n => n.props['aria-label'] === 'choose')[0].props.onChange({ target: { value: 'target' } });
  ui.nodes(n => n.type === 'select' && n.props.value === 'rename')[0].props.onChange({ target: { value: 'selected' } });
  ui.render(); await settle(); ui.render();
  const selector = ui.nodes(n => n.props['aria-label'] === 'chooseSession')[0];
  assert.equal(selector.props.disabled, false);
  selector.props.onChange({ target: { value: 'original' } });
  ui.render();
  const submit = ui.nodes(n => n.type === 'button' && n.children.includes('import'))[0];
  assert.equal(submit.props.disabled, false);
  await submit.props.onClick();
  assert.deepEqual(ui.requests.at(-1), { action: 'import', generation: 'gen', ids: ['one', 'two'], workspaceId: 'target', mergeSessionId: 'original' });
  assert.equal(ui.refreshes(), 2);
  ui.render();
  const open = ui.nodes(n => n.type === 'button' && n.children.includes('open'));
  assert.equal(open.length, 1);
  await open[0].props.onClick();
  assert.deepEqual(ui.opened, ['copy']);
});

test('existing-session dedup shows distinct IDs and excludes the import queue', async () => {
  const ui = mountPanel();
  ui.render(); await settle(); ui.render();
  const toggle = ui.nodes(n => n.props.type === 'checkbox')[0] ?? ui.nodes(n => n.props.onChange && n.props.label === 'groupCheck')[0];
  toggle.props.onChange({ target: { checked: true } });
  ui.nodes(n => n.props['aria-label'] === 'choose')[0].props.onChange({ target: { value: 'target' } });
  ui.nodes(n => n.type === 'select' && n.props.value === 'rename')[0].props.onChange({ target: { value: 'deduplicate' } });
  ui.render(); await settle(); ui.render();
  const options = ui.nodes(n => n.type === 'option' && ['original', 'second-peer'].includes(n.props.value));
  assert.deepEqual(options.map(n => n.children[0]), ['422 · original', '422 · ond-peer']);
  ui.nodes(n => n.props['aria-label'] === 'baseSession')[0].props.onChange({ target: { value: 'original' } });
  ui.render();
  const button = () => ui.nodes(n => n.type === 'button' && n.children.includes('mergeExisting'))[0];
  assert.equal(button().props.disabled, true);
  const peer = ui.nodes(n => n.type === 'label' && n.children.includes(' 422 · ond-peer'))[0];
  peer.children[0].props.onChange({ target: { checked: true } });
  ui.render();
  assert.equal(button().props.disabled, false);
  await button().props.onClick();
  assert.deepEqual(ui.requests.at(-1), { action: 'merge-existing', workspaceId: 'target', mergeSessionId: 'original', peerSessionIds: ['second-peer'] });
  ui.render();
  assert.ok(ui.nodes(n => n.children.some(c => typeof c === 'string' && c.includes('2 removedDuplicates') && c.includes('truncated'))).length);
});

test('named merge sends the external selection and the explicitly checked DSH peers', async () => {
  const ui = mountPanel();
  ui.render(); await settle(); ui.render();
  const toggle = ui.nodes(n => n.props.type === 'checkbox')[0] ?? ui.nodes(n => n.props.onChange && n.props.label === 'groupCheck')[0];
  toggle.props.onChange({ target: { checked: true } });
  ui.nodes(n => n.props['aria-label'] === 'choose')[0].props.onChange({ target: { value: 'target' } });
  ui.nodes(n => n.type === 'select' && n.props.value === 'rename')[0].props.onChange({ target: { value: 'selected' } });
  ui.render(); await settle(); ui.render();
  ui.nodes(n => n.props['aria-label'] === 'chooseSession')[0].props.onChange({ target: { value: 'original' } });
  ui.render();
  const peer = ui.nodes(n => n.type === 'label' && n.children.includes(' 422 · ond-peer'))[0];
  peer.children[0].props.onChange({ target: { checked: true } });
  ui.render();
  const button = () => ui.nodes(n => n.type === 'button' && n.children.includes('import'))[0];
  assert.equal(button().props.disabled, true);
  ui.nodes(n => n.props['aria-label'] === 'copyTitle')[0].props.onChange({ target: { value: '422-new' } });
  ui.render();
  assert.equal(button().props.disabled, false);
  await button().props.onClick();
  assert.deepEqual(ui.requests.at(-1), { action: 'import', generation: 'gen', ids: ['one', 'two'], workspaceId: 'target', mergeSessionId: 'original', peerSessionIds: ['second-peer'], copyTitle: '422-new' });
});
