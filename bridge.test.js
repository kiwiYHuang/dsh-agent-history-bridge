import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFile, mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { zstdCompressSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { scanHistory, readHistory } from './scanner.js';
import { createHistoryHandler, deriveMessagesFromEvents, loadSessionRuntime } from './index.js';
import { combineTranscripts, prepareTranscript, toSessionEvents } from './migration.js';

const call = (handler, body) => handler(new Request('http://127.0.0.1/api/agent-history-bridge', {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-dsh-agent-history': '1' }, body: JSON.stringify(body),
}));
const pathOf = (root, path) => join(root, ...path.split('/'));
async function put(root, path, body) {
  const file = pathOf(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, body);
  return file;
}
const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n');
async function fixture(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'dsh-history-test-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  return home;
}

test('recognized plaintext sources, compressed Codex and OpenCode SQLite', async t => {
  const home = await fixture(t);
  await put(home, '.claude/projects/project-id/a.jsonl', jsonl([
    { type: 'user', cwd: home, sessionId: 'claude-a', message: { role: 'user', content: [{ type: 'text', text: 'Claude Code request' }, { type: 'tool_result', content: 'DO NOT TRANSFER' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Claude Code task response' }] } },
  ]) + '\n{');
  await put(home, '.codex/sessions/2026/12/01/rollout-c.jsonl.zst', zstdCompressSync(Buffer.from(jsonl([
    { type: 'session_meta', payload: { id: 'codex-c', cwd: home } },
    { type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'DO NOT TRANSFER' }] } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: 'Codex request' }] } } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'AgentMessage', content: [{ type: 'Text', text: 'Codex task response' }] } } },
  ]))));
  await put(home, '.gemini/antigravity/brain/id/.system_generated/logs/transcript_full.jsonl', jsonl([
    { type: 'SYSTEM_MESSAGE', content: 'DO NOT TRANSFER' },
    { type: 'USER_INPUT', content: 'Antigravity request' },
    { type: 'PLANNER_RESPONSE', content: 'Antigravity task response', thinking: 'DO NOT TRANSFER' },
  ]));
  for (const [dir, name] of [['.workbuddy', 'WorkBuddy'], ['.codebuddy', 'CodeBuddy']]) {
    await put(home, `${dir}/projects/project/id.jsonl`, jsonl([
      { type: 'message', role: 'user', cwd: home, content: [{ type: 'input_text', text: `Automation wrapper\n<user_query>${name} request</user_query>` }] },
      { type: 'ai-title', aiTitle: `${name} title` },
      { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: `${name} task response` }, { type: 'image_blob_ref', blob_path: 'DO NOT TRANSFER' }] },
    ]));
  }
  await put(home, '.pi/agent/sessions/--demo--/session.jsonl', jsonl([
    { type: 'session', version: 3, id: 'pi-session', cwd: home },
    { type: 'message', id: 'root', parentId: null, message: { role: 'user', content: 'Pi request' } },
    { type: 'message', id: 'abandoned', parentId: 'root', message: { role: 'assistant', content: 'DO NOT TRANSFER' } },
    { type: 'message', id: 'reply', parentId: 'root', message: { role: 'assistant', content: [{ type: 'text', text: 'Pi task response' }] } },
    { type: 'session_info', id: 'title', parentId: 'reply', name: 'Pi title' },
  ]));
  const dbPath = await put(home, '.local/share/opencode/opencode.db', '');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('create table session_v2(id,title,directory,time_updated); create table session_message(id,session_id,type,seq,data); create table session_part(message_id,session_id,ordinal,type,data);');
    db.prepare('insert into session_v2 values (?,?,?,?)').run('o', 'OpenCode title', home, Date.now());
    const stmt = db.prepare('insert into session_message values (?,?,?,?,?)');
    stmt.run('u', 'o', 'user', 1, JSON.stringify({ text: 'OpenCode request' }));
    stmt.run('a', 'o', 'assistant', 2, JSON.stringify({ content: [{ type: 'text', text: 'OpenCode task response' }, { type: 'reasoning', text: 'DO NOT TRANSFER' }] }));
  } finally { db.close(); }
  const result = await scanHistory({ home, env: {} });
  assert.equal(result.tasks.length, 7);
  for (const s of result.sources) {
    assert.equal(s.count, 1, s.id);
    const task = result.tasks.find(x => x.source === s.id);
    const transcript = await readHistory(task);
    assert.deepEqual(transcript.messages.map(m => m.role), ['user', 'assistant']);
    assert.deepEqual(transcript.messages.map(m => m.text), [`${s.name} request`, `${s.name} task response`]);
    assert.ok(task.tokens > 0);
  }
});

test('WorkBuddy keeps native titles and recent text from a large primary transcript', async t => {
  const home = await fixture(t);
  const wb = '.workbuddy';
  const dbPath = await put(home, `${wb}/workbuddy.db`, '');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec('create table sessions(id primary key,cwd,title,custom_title,updated_at,last_activity_at,deleted_at)');
    const insert = db.prepare('insert into sessions values (?,?,?,?,?,?,?)');
    insert.run('main', home, 'Generated name', 'Native name', 1796867416149, 1796867412864, null);
    insert.run('deleted', home, 'Deleted name', null, 1796867416149, 1796867412864, 1796867416200);
  } finally { db.close(); }
  const user = content => ({ type: 'message', role: 'user', sessionId: 'main', content });
  const assistant = content => ({ type: 'message', role: 'assistant', sessionId: 'main', content });
  const path = await put(home, `${wb}/projects/project/main.jsonl`, jsonl([
    user('Old question'), { type: 'tool', ignored: 'x'.repeat(41 * 1024 * 1024) },
    user('Newest question'), { type: 'tool', ignored: 'x'.repeat(7 * 1024 * 1024) },
    { ...user('Background notification'), providerData: { isMeta: true, backgroundTaskNotification: true } }, assistant('Newest answer'),
  ]));
  await put(home, `${wb}/projects/project/deleted.jsonl`, jsonl([{ ...user('Deleted question'), sessionId: 'deleted' }]));
  const { tasks } = await scanHistory({ home, env: {} });
  const workbuddy = tasks.filter(task => task.source === 'workbuddy');
  assert.deepEqual(workbuddy.map(task => task.title), ['Native name']);
  const transcript = await readHistory(workbuddy[0]);
  assert.equal(transcript.truncated, true);
  assert.deepEqual(transcript.messages.map(message => message.text), ['Newest question', 'Newest answer']);
  await appendFile(path, '\n' + jsonl([user('Later question'), assistant('Later answer')]));
  assert.deepEqual(await readHistory(workbuddy[0]), transcript);
  const refreshed = (await scanHistory({ home, env: {} })).tasks.find(task => task.id === workbuddy[0].id);
  assert.notEqual(refreshed._revision, workbuddy[0]._revision);
  assert.equal((await readHistory(refreshed)).messages.at(-1).text, 'Later answer');
});

test('bounded recent Unicode transcript and historical provenance', () => {
  const input = [{ role: 'user', text: 'obsolete' }, { role: 'assistant', text: '中🙂中🙂中🙂' }];
  const bounded = prepareTranscript(input, { maxBytes: 9 });
  assert.equal(bounded.truncated, true);
  assert.deepEqual(bounded.messages, [{ role: 'assistant', text: '中🙂' }]);
  const events = toSessionEvents({ ...bounded, title: ' Sample ', source: 'fixture', time: 1234 });
  assert.ok(events.every((e, i) => e.seq === i));
  assert.ok(events.find(e => e.type === 'user/message').data.content[0].text.includes('historical reference'));
  assert.deepEqual(events.filter(e => e.type === 'assistant/message').map(e => e.data.message.content[0].text), ['中🙂']);
});

test('DSH native JSONL storage can reopen imported and merged conversations', { skip: !process.versions.electron }, async t => {
  const root = await fixture(t);
  const require = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'));
  const load = name => import(pathToFileURL(require.resolve(name)).href);
  const { Context } = await load('@deepseek-ai/cordis');
  const jsonl = await load('@deepseek-ai/dsh-session-persistence-jsonl');
  const persistedData = await load('@deepseek-ai/dsh-session-data-persisted');
  const runtime = await loadSessionRuntime();
  const { SESSION_FORMAT_VERSION } = runtime;
  const ctx = new Context();
  const fiber = ctx.plugin(jsonl, { root: join(root, 'history'), compression: 'none' });
  const dataFiber = ctx.plugin(persistedData.default ?? persistedData);
  try {
    await Promise.all([fiber.await(), dataFiber.await()]);
    // The agent registry needs the full agent loop; mirror only the import
    // contract: flush the seed, then close the data on dispose.
    const agents = {
      async createFromData(data, { signal } = {}) {
        signal?.throwIfAborted();
        await data.flush();
        return { async dispose() { await data.close(); } };
      },
    };
    const id = '0bdfc8c0-0213-89a6-aabc-09c87dbb5363';
    const header = { version: SESSION_FORMAT_VERSION, id, createdAt: 12345, cwd: root, isSeeded: false };
    const events = toSessionEvents({ messages: [{ role: 'user', text: 'Persistent question' }, { role: 'assistant', text: 'Persistent answer' }], source: 'fixture', title: 'Persistent title', time: 12345 });
    const writer = await ctx.sessionPersistence.create(header);
    try { await writer.append(events); await writer.flush(); } finally { await writer.close(); }
    const reader = await ctx.sessionPersistence.open(id, 'read');
    try {
      const { events: replay } = await reader.read(0, 25001);
      assert.equal(deriveMessagesFromEvents(runtime, replay).find(m => m.role === 'assistant').content[0].text, 'Persistent answer');
      assert.equal(reader.header.cwd, root);
    } finally { await reader.close(); }

    const workspace = { id: 'real-jsonl', path: root, sessionIds: [id], async attachSession(sessionId) { this.sessionIds.push(sessionId); } };
    const task = { id: 'native-source', source: 'workbuddy', title: 'Persistent title', cwd: root };
    const otherTask = { ...task, id: 'native-source-other', title: 'An unrelated title' };
    const handler = createHistoryHandler({ connection: { allowsRemoteAuthorities: false }, sessionData: ctx.sessionData, agents, sessionPersistence: ctx.sessionPersistence, workspaceRegistry: { list: () => [workspace], get: key => key === workspace.id ? workspace : undefined } }, {
      scan: async () => ({ sources: [{ id: 'workbuddy', name: 'WorkBuddy' }], tasks: [task, otherTask] }),
      read: async item => ({ messages: [{ role: 'user', text: 'External question' }, { role: 'assistant', text: item === task ? 'External answer' : 'Other answer' }] }),
    });
    const { generation } = await (await call(handler, { action: 'scan' })).json();
    const { items: [merged] } = await (await call(handler, { action: 'import', generation, ids: [task.id], workspaceId: workspace.id, taskConflict: 'merge' })).json();
    assert.equal(merged.status, 'merged', JSON.stringify(merged));
    assert.notEqual(merged.sessionId, id);
    const original = await ctx.sessionPersistence.open(id, 'read');
    try { assert.deepEqual((await original.read(0, 25001)).events, events); } finally { await original.close(); }
    const copy = await ctx.sessionPersistence.open(merged.sessionId, 'read');
    try {
      const { events: replay } = await copy.read(0, 25001);
      assert.deepEqual(deriveMessagesFromEvents(runtime, replay).filter(m => m.role === 'assistant').map(m => m.content[0].text), ['Persistent answer', 'External answer']);
    } finally { await copy.close(); }

    const { items } = await (await call(handler, { action: 'import', generation, ids: [task.id, otherTask.id], workspaceId: workspace.id, mergeSessionId: id })).json();
    const combinedId = items[0].sessionId;
    assert.deepEqual(items.map(item => [item.status, item.sessionId]), [['merged', combinedId], ['merged', combinedId]]);
    assert.notEqual(combinedId, merged.sessionId);
    const combined = await ctx.sessionPersistence.open(combinedId, 'read');
    try {
      const { events: replay } = await combined.read(0, 25001);
      assert.deepEqual(deriveMessagesFromEvents(runtime, replay).filter(m => m.role === 'assistant').map(m => m.content[0].text), ['Persistent answer', 'External answer', 'Other answer']);
    } finally { await combined.close(); }
  } finally { await Promise.all([dataFiber.dispose(), fiber.dispose()]); }
});

test('HTTP request boundaries and durable store / deduplicated attach lifecycle', async t => {
  const home = await fixture(t), records = new Map(), order = [];
  const workspace = { id: 'target', title: 'Test destination', path: home, sessionIds: [], async attachSession(id) { assert.ok(records.get(id).flushed); order.push('attach'); this.sessionIds.push(id); } };
  const connection = { allowsRemoteAuthorities: false };
  const sessionPersistence = {
    async stat(id) { const r = records.get(id); return r ? { header: r.header, eventCount: r.events.length } : undefined; },
    async open(id, access) {
      assert.equal(access, 'read');
      const r = records.get(id);
      return { header: r.header, inheritedEventCount: 0, async read(offset, length) { return { events: r.events.slice(offset, offset + length), eventState: 'detached' }; }, async close() {} };
    },
    async create(header) {
      const r = { header, events: [], flushed: false };
      records.set(header.id, r);
      return { async append(events) { order.push('append'); r.events = events; }, async flush() { order.push('flush'); r.flushed = true; }, async close() { order.push('close'); } };
    },
  };
  const sessionData = {
    async create(header, { seed, signal } = {}) {
      signal?.throwIfAborted();
      const handle = await sessionPersistence.create(header);
      await handle.append(seed ?? []);
      return { header, async flush() { await handle.flush(); }, async close() { await handle.close(); } };
    },
  };
  const agents = {
    async createFromData(data, { signal } = {}) {
      signal?.throwIfAborted();
      await data.flush();
      return { async dispose() { await data.close(); } };
    },
  };
  const validate = process.versions.electron ? await loadSessionRuntime() : {
    validateSessionLog(header, events) { assert.equal(events.at(-1).type, 'session/title'); },
    SESSION_FORMAT_VERSION: 999,
    foldSurface(events) {
      const nodes = [];
      for (const event of events) {
        if (event.type === 'user/message' || event.type === 'system/message' || event.type === 'developer/message' || event.type === 'assistant/message' || event.type === 'tool/result') nodes.push(event.seq);
      }
      return { nodes, projectedMessages: new Map() };
    },
    deriveEventMessage(event, projectedMessages) {
      const projected = projectedMessages?.get(event.seq);
      if (projected !== undefined) return projected;
      switch (event.type) {
        case 'user/message': return event.data;
        case 'system/message': case 'developer/message': case 'assistant/message':
          return event.data.message.content.length === 0 ? null : event.data.message;
        default: return null;
      }
    },
  };
  const handler = createHistoryHandler({ connection, sessionData, agents, sessionPersistence, workspaceRegistry: { list: () => [workspace], get: id => id === workspace.id ? workspace : undefined } }, {
    async scan() { return { sources: [{ id: 'codex' }], tasks: [{ id: 'fixture', source: 'codex', title: 'Fixture title', updatedAt: 12345, _ref: { file: 'private' } }] }; },
    async read() { return { messages: [{ role: 'user', text: 'A fixture question' }, { role: 'assistant', text: 'A fixture answer' }, { role: 'assistant', text: 'Second step' }, { role: 'user', text: 'Last historical question' }] }; },
    async loadRuntime() { return validate; },
  });
  const request = (input, site = 'same-origin', marker = '1') => handler(new Request('http://127.0.0.1/api/agent-history-bridge', { method: 'POST', headers: { 'content-type': 'application/json', ...(site ? { 'sec-fetch-site': site } : {}), ...(marker ? { 'x-dsh-agent-history': marker } : {}) }, body: JSON.stringify(input) }));
  assert.equal((await request({ action: 'scan' }, 'cross-site')).status, 403);
  assert.equal((await request({ action: 'scan' }, null, null)).status, 403);
  assert.equal((await request({ action: 'scan' }, null)).status, 200);
  connection.allowsRemoteAuthorities = true;
  assert.equal((await request({ action: 'scan' })).status, 403);
  connection.allowsRemoteAuthorities = false;
  assert.equal((await request({ action: 'preview', id: 'fixture' })).status, 409);
  const scan = await (await request({ action: 'scan' })).json();
  assert.equal(scan.tasks[0]._ref, undefined);
  const params = { ids: ['fixture', 'fixture'], generation: scan.generation, workspaceId: 'target' };
  assert.equal((await request({ action: 'preview', generation: scan.generation, id: 'never-scanned' })).status, 404);
  assert.equal((await (await request({ ...params, action: 'export' })).json()).tasks.length, 1);
  const run = async () => (await (await request({ ...params, action: 'import' })).json()).items[0];
  const imported = await run();
  assert.equal(imported.status, 'imported', imported.reason);
  assert.deepEqual(await run(), { id: 'fixture', status: 'existing', sessionId: imported.sessionId, workspaceId: workspace.id, workspaceTitle: workspace.title, title: 'Fixture title' });
  assert.deepEqual(order, ['append', 'flush', 'close', 'attach']);
  if (process.versions.electron) {
    const record = records.get(imported.sessionId);
    const messages = deriveMessagesFromEvents(validate, record.events);
    assert.ok(messages.some(m => m.role === 'assistant' && m.content[0].text === 'A fixture answer'));
    assert.ok(messages.some(m => m.role === 'user' && m.content[0].text === 'Last historical question'));
  }
});

test('scans on demand, coalesces scans and preserves the cache after failed refresh', async () => {
  let calls = 0, release, fail = false, workspaces = [];
  const task = { id: 'cached', source: 'codex', title: 'Cached title' };
  const ctx = { connection: { allowsRemoteAuthorities: false }, workspaceRegistry: { list: () => workspaces } };
  const handler = createHistoryHandler(ctx, {
    scan: async () => {
      calls++;
      if (fail) throw new Error('forced failure');
      if (calls === 1) await new Promise(resolve => { release = resolve; });
      return { sources: [{ id: 'codex' }], tasks: [task] };
    },
    read: async () => ({ messages: [{ role: 'user', text: 'cached transcript' }] }),
  });
  assert.equal(calls, 0);
  const a = call(handler, { action: 'scan' });
  const b = call(handler, { action: 'scan', force: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  release();
  const first = await (await a).json();
  assert.deepEqual(await (await b).json(), first);
  assert.ok(Number.isFinite(Date.parse(first.scannedAt)));
  workspaces = [{ id: 'new-target', title: 'A new workspace', path: 'example' }];
  assert.deepEqual(await (await call(handler, { action: 'scan', force: false })).json(), { ...first, workspaces });
  assert.equal(calls, 1);
  assert.equal((await call(handler, { action: 'scan', force: 'true' })).status, 400);
  fail = true;
  assert.equal((await call(handler, { action: 'scan', force: true })).status, 500);
  assert.equal((await call(handler, { action: 'preview', id: task.id, generation: first.generation })).status, 200);
  fail = false;
  const refreshed = await (await call(handler, { action: 'scan', force: true })).json();
  assert.notEqual(refreshed.generation, first.generation);
  assert.equal((await call(handler, { action: 'preview', id: task.id, generation: first.generation })).status, 409);
});

async function importFixture(t, tasks) {
  const home = await fixture(t), records = new Map(), workspaces = [];
  // DSH 0.3 removed the Session class's static factories; the runtime is now
  // the pure validators and the surface fold. Plain Node mirrors them for the
  // event shapes this bridge writes.
  const loadRuntime = process.versions.electron ? loadSessionRuntime : async () => ({
    validateSessionLog() {},
    SESSION_FORMAT_VERSION: 999,
    foldSurface(events) {
      const nodes = [];
      for (const event of events) {
        if (event.type === 'user/message' || event.type === 'system/message' || event.type === 'developer/message' || event.type === 'assistant/message' || event.type === 'tool/result') nodes.push(event.seq);
      }
      return { nodes, projectedMessages: new Map() };
    },
    deriveEventMessage(event, projectedMessages) {
      const projected = projectedMessages?.get(event.seq);
      if (projected !== undefined) return projected;
      switch (event.type) {
        case 'user/message': return event.data;
        case 'system/message': case 'developer/message': case 'assistant/message':
          return event.data.message.content.length === 0 ? null : event.data.message;
        default: return null;
      }
    },
  });
  const { SESSION_FORMAT_VERSION } = await loadRuntime();
  const registry = {
    list: () => workspaces.slice(),
    get: id => workspaces.find(workspace => workspace.id === id),
    async create(path, title) {
      const canonical = await realpath(path);
      const known = workspaces.find(workspace => workspace.path === canonical);
      if (known) return known;
      const workspace = { id: `workspace-${workspaces.length + 1}`, title, path: canonical, sessionIds: [], async attachSession(id) {
        assert.equal(records.get(id).header.cwd, this.path);
        assert.equal(records.get(id).flushed, true);
        this.sessionIds.push(id);
      } };
      workspaces.unshift(workspace);
      return workspace;
    },
  };
  const persistence = {
    async stat(id) {
      const record = records.get(id);
      return record && { header: record.header, eventCount: record.events.length, sizeBytes: record.sizeBytes };
    },
    async open(id, access) {
      assert.equal(access, 'read');
      const record = records.get(id);
      return { header: record.header, inheritedEventCount: 0, async read(offset, length) { return { events: record.events.slice(offset, offset + length), eventState: 'detached' }; }, async close() {} };
    },
    async create(header) {
      assert.ok(!records.has(header.id));
      const record = { header, events: [], flushed: false };
      records.set(header.id, record);
      return { async append(events) { record.events = events; }, async flush() { record.flushed = true; }, async close() {} };
    },
  };
  // DSH 0.3 writes through ctx.sessionData and ctx.agents; mirror the import
  // contract over the in-memory persistence fake.
  const sessionData = {
    async create(header, { seed, signal } = {}) {
      signal?.throwIfAborted();
      const handle = await persistence.create(header);
      await handle.append(seed ?? []);
      return { header, async flush() { await handle.flush(); }, async close() { await handle.close(); } };
    },
  };
  const agents = {
    async createFromData(data, { signal } = {}) {
      signal?.throwIfAborted();
      await data.flush();
      return { async dispose() { await data.close(); } };
    },
  };
  const ctx = { connection: { allowsRemoteAuthorities: false }, workspaceRegistry: registry, sessionPersistence: persistence, sessionData, agents };
  const options = {
    dshHome: home, loadRuntime,
    scan: async () => ({ sources: [{ id: 'codex', name: 'Codex' }, { id: 'pi', name: 'Pi' }], tasks }),
    read: async task => ({ messages: [{ role: 'user', text: `${task.id} question` }, { role: 'assistant', text: `${task.id} answer` }] }),
  };
  const seed = async (workspace, id, ...titles) => {
    const events = toSessionEvents({ messages: [{ role: 'user', text: `${id} question` }, { role: 'assistant', text: `${id} answer` }], title: titles[0], source: 'fixture', time: 12345 });
    for (const title of titles.slice(1)) events.push({ ...events.at(-1), seq: events.length, data: { ...events.at(-1).data, title } });
    records.set(id, { events, header: { id, cwd: workspace.path, createdAt: 12345, isSeeded: false, version: SESSION_FORMAT_VERSION }, flushed: true });
    await workspace.attachSession(id);
  };
  const list = async (handler = createHistoryHandler(ctx, options)) => (await call(handler, { action: 'scan' })).json();
  const request = async (parameters, handler = createHistoryHandler(ctx, options)) => {
    const { generation } = await list(handler);
    return call(handler, { action: 'import', generation, ...parameters });
  };
  const mergeTargets = workspaceId => call(createHistoryHandler(ctx, options), { action: 'merge-targets', workspaceId });
  return { home, records, registry, seed, request, list, mergeTargets, options };
}

const sourceTask = (id, fields = {}) => ({ id, title: 'Build tools', group: 'Demo', source: 'codex', updatedAt: 12345, ...fields });

test('independent groups normalize cwd and create durable workspace paths only under DSH_HOME', async t => {
  const tasks = [
    sourceTask('a', { cwd: 'C:/Projects/Demo/' }), sourceTask('b', { cwd: 'c:\\projects\\demo\\.' }),
    sourceTask('c', { cwd: 'C:/Another/Demo' }), sourceTask('d'), sourceTask('e', { source: 'pi' }),
    sourceTask('f', { cwd: 'C:/Projects/Demo/', source: 'pi' }),
  ];
  const { home, registry, request, list } = await importFixture(t, tasks);
  const { tasks: catalog } = await list();
  assert.equal(catalog[0].groupKey, catalog[1].groupKey);
  assert.notEqual(catalog[0].groupKey, catalog[5].groupKey);
  const existingPath = await mkdtemp(join(home, 'existing-'));
  const existing = await registry.create(existingPath, 'Demo');
  const params = { mode: 'independent', ids: tasks.map(task => task.id) };
  const { items } = await (await request(params)).json();
  assert.ok(items.every(item => item.status === 'imported'), JSON.stringify(items));
  assert.equal(registry.list().length, 6);
  assert.equal(items[0].workspaceId, items[1].workspaceId);
  assert.notEqual(items[0].workspaceId, items[5].workspaceId);
  assert.equal(items[1].title, 'Codex-Build tools');
  assert.notEqual(items[0].workspaceId, existing.id);
  assert.equal(items[0].workspaceTitle, 'Codex-Demo');
  for (const item of items) assert.ok(registry.get(item.workspaceId).path.startsWith(join(home, 'agent-history-bridge', 'workspaces') + (process.platform === 'win32' ? '\\' : '/')));
  const retry = await (await request({ ...params, ids: [...params.ids].reverse() })).json();
  assert.deepEqual(retry.items.map(item => [item.status, item.sessionId, item.title]), [...items].reverse().map(item => ['existing', item.sessionId, item.title]));
  assert.equal(registry.list().length, 6);
});

test('group merge uses a single matching workspace and refuses ambiguous destinations', async t => {
  const { home, registry, request } = await importFixture(t, [sourceTask('a'), sourceTask('b')]);
  const workspace = await registry.create(await mkdtemp(join(home, 'existing-')), 'demo');
  const params = { mode: 'independent', groupConflict: 'merge' };
  const { items: [a] } = await (await request({ ...params, ids: ['a'] })).json();
  assert.equal(a.workspaceId, workspace.id);
  assert.equal(a.status, 'imported');
  await registry.create(await mkdtemp(join(home, 'other-')), 'Demo');
  const { items: [b] } = await (await request({ ...params, ids: ['b'] })).json();
  assert.deepEqual(b, { id: 'b', status: 'failed', reason: 'ambiguous-group-title' });
  assert.equal((await request({ ...params, ids: ['b'], workspaceId: workspace.id })).status, 400);
  assert.equal((await request({ ...params, ids: ['b'], taskConflict: 'overwrite' })).status, 400);
});

test('Desktop task merge works without the shell-only installation variable', { skip: !process.versions.electron }, async t => {
  const fixture = await importFixture(t, [sourceTask('desktop')]);
  const workspace = await fixture.registry.create(fixture.home, 'Desktop project');
  await fixture.seed(workspace, 'original', 'Build tools');
  const anchor = process.env.DSH_INSTALL_DIR;
  try {
    delete process.env.DSH_INSTALL_DIR;
    const response = await fixture.request({ ids: ['desktop'], workspaceId: workspace.id, taskConflict: 'merge' });
    const data = await response.json();
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.equal(data.items[0].status, 'merged');
  } finally {
    if (anchor !== undefined) process.env.DSH_INSTALL_DIR = anchor;
  }
});

test('task merge detects current title, replays both transcripts into a new session and deduplicates retries', async t => {
  const { home, records, registry, seed, request } = await importFixture(t, [sourceTask('a'), sourceTask('b'), sourceTask('c')]);
  const workspace = await registry.create(home, 'Destination');
  await seed(workspace, 'native-1', 'Older title', 'BUILD TOOLS');
  const original = JSON.stringify(records.get('native-1'));
  const params = { workspaceId: workspace.id, taskConflict: 'merge', ids: ['a'] };
  const { items: [a] } = await (await request(params)).json();
  assert.equal(a.status, 'merged', JSON.stringify(a));
  assert.equal(a.mergedFromSessionId, 'native-1');
  assert.equal(a.title, 'Build tools (merged)');
  assert.equal(JSON.stringify(records.get('native-1')), original);
  const replay = records.get(a.sessionId).events;
  assert.deepEqual(replay.filter(event => event.type === 'assistant/message').map(event => event.data.message.content[0].text), ['native-1 answer', 'a answer']);
  const userTexts = replay.filter(event => event.type === 'user/message').map(event => event.data.content[0].text);
  assert.ok(userTexts.includes('native-1 question') && userTexts.includes('a question'));
  await seed(workspace, 'native-2', 'Build tools');
  const { items: [existing, b] } = await (await request({ ...params, ids: ['a', 'b'] })).json();
  assert.equal(existing.status, 'existing');
  assert.equal(existing.sessionId, a.sessionId);
  assert.equal(existing.title, a.title);
  assert.equal(b.status, 'failed');
  assert.equal(b.reason, 'ambiguous-task-title');
  await seed(workspace, 'native-3', 'Codex-Build tools');
  const { items: [c] } = await (await request({ workspaceId: workspace.id, ids: ['c'] })).json();
  assert.equal(c.status, 'imported');
  assert.equal(c.title, 'Codex-Build tools (2)');
});

test('merge-targets returns only current titles from the exact workspace and respects lookup bounds', async t => {
  const { home, records, registry, seed, mergeTargets } = await importFixture(t, []);
  const workspace = await registry.create(home, 'Destination');
  const other = await registry.create(await mkdtemp(join(home, 'other-')), 'Destination');
  await seed(workspace, 'native-1', 'Older title', '422');
  await seed(workspace, 'native-2', '422');
  await seed(other, 'foreign', 'Unrelated');
  assert.deepEqual(await (await mergeTargets(workspace.id)).json(), { sessions: [{ id: 'native-1', title: '422' }, { id: 'native-2', title: '422' }] });
  assert.deepEqual(await (await mergeTargets(undefined)).json(), { error: 'invalid-destination' });
  assert.equal((await mergeTargets('missing')).status, 404);
  records.get('native-1').sizeBytes = 17 * 1024 * 1024;
  assert.deepEqual(await (await mergeTargets(workspace.id)).json(), { error: 'destination-history-limit' });
});

test('updated source revisions create a fresh merge copy without duplicating an unchanged revision', async t => {
  const task = sourceTask('tracked', { source: 'workbuddy', _revision: 'first' });
  const { home, registry, seed, request } = await importFixture(t, [task]);
  const workspace = await registry.create(home, 'Test destination');
  await seed(workspace, 'target', 'Existing title');
  const params = { ids: [task.id], workspaceId: workspace.id, mergeSessionId: 'target' };
  const merge = async () => (await (await request(params)).json()).items[0];
  const first = await merge();
  assert.equal(first.status, 'merged');
  assert.equal((await merge()).sessionId, first.sessionId);
  task._revision = 'second';
  const second = await merge();
  assert.equal(second.status, 'merged');
  assert.notEqual(second.sessionId, first.sessionId);
  assert.ok(workspace.sessionIds.includes('target'));
  assert.ok(workspace.sessionIds.includes(first.sessionId));
});

test('explicit merge combines unrelated titles into one new copy, and a reordered retry returns the same merge', async t => {
  const { home, records, registry, seed, request } = await importFixture(t, [sourceTask('a'), sourceTask('b', { title: 'Second title', source: 'pi' })]);
  const workspace = await registry.create(home, 'Destination');
  await seed(workspace, 'native-1', 'Older title', '422');
  await seed(workspace, 'native-2', '422');
  const original = JSON.stringify(records.get('native-1'));
  const params = { workspaceId: workspace.id, mergeSessionId: 'native-1', ids: ['b', 'a', 'b'] };
  const response = await request(params);
  const data = await response.json();
  assert.equal(response.status, 200, JSON.stringify(data));
  const { items: [b, a] } = data;
  const copy = a.sessionId;
  assert.deepEqual(data.items.map(item => [item.id, item.status, item.sessionId, item.mergedFromSessionId]), [['b', 'merged', copy, 'native-1'], ['a', 'merged', copy, 'native-1']]);
  assert.equal(b.title, '422 (merged)');
  assert.deepEqual(workspace.sessionIds, ['native-1', 'native-2', copy]);
  assert.equal(records.size, 3);
  assert.equal(JSON.stringify(records.get('native-1')), original);
  const replay = records.get(copy).events;
  assert.deepEqual(replay.filter(event => event.type === 'assistant/message').map(event => event.data.message.content[0].text), ['native-1 answer', 'a answer', 'b answer']);
  const userTexts = replay.filter(event => event.type === 'user/message').map(event => event.data.content[0].text);
  assert.deepEqual(userTexts.filter(text => text.endsWith(' question')), ['native-1 question', 'a question', 'b question']);
  const { items: retry } = await (await request({ ...params, ids: ['a', 'b'] })).json();
  assert.deepEqual(retry.map(item => [item.id, item.status, item.sessionId]), [['a', 'merged', copy], ['b', 'merged', copy]]);
  assert.equal(records.size, 3);
  assert.deepEqual(workspace.sessionIds, ['native-1', 'native-2', copy]);
  const { items: [subset] } = await (await request({ ...params, ids: ['a'] })).json();
  const { items: [other] } = await (await request({ ...params, mergeSessionId: 'native-2' })).json();
  assert.notEqual(subset.sessionId, copy);
  assert.notEqual(other.sessionId, copy);
  assert.notEqual(other.sessionId, subset.sessionId);
});

test('existing DSH copies merge once, deduplicate identical turns, and preserve originals', async t => {
  const { home, records, registry, seed, request } = await importFixture(t, []);
  const workspace = await registry.create(home, 'Destination');
  await seed(workspace, 'native-1', '422');
  await seed(workspace, 'native-2', '422 (merged)');
  const source = records.get('native-1');
  const peer = records.get('native-2');
  for (const event of peer.events) {
    if (event.type === 'user/message') event.data.content[0].text = event.data.content[0].text.replace('native-2', 'native-1');
    if (event.type === 'assistant/message') event.data.message.content[0].text = 'native-1 answer';
  }
  const before = JSON.stringify([source, peer]);
  const params = { action: 'merge-existing', workspaceId: workspace.id, mergeSessionId: 'native-1', peerSessionIds: ['native-2'] };
  const response = await request(params);
  assert.equal(response.status, 200);
  const { items: [result] } = await response.json();
  assert.equal(result.status, 'merged');
  assert.equal(result.duplicatesRemoved, 1);
  assert.equal(records.get(result.sessionId).events.filter(e => e.type === 'assistant/message').length, 1);
  assert.equal(JSON.stringify([source, peer]), before);
  assert.equal((await (await request(params)).json()).items[0].sessionId, result.sessionId);
  assert.equal((await request({ ...params, peerSessionIds: ['missing'] })).status, 404);
});

test('named merge combines three DSH sessions with an external task without modifying originals', async t => {
  const { home, records, registry, seed, request } = await importFixture(t, [sourceTask('external', { source: 'antigravity' })]);
  const workspace = await registry.create(home, 'Destination');
  for (const id of ['base', 'peer1', 'peer2']) await seed(workspace, id, id);
  const originals = JSON.stringify(['base', 'peer1', 'peer2'].map(id => records.get(id)));
  const params = { workspaceId: workspace.id, mergeSessionId: 'base', peerSessionIds: ['peer2', 'peer1'], copyTitle: '422-new', ids: ['external'] };
  const { items: [result] } = await (await request(params)).json();
  assert.equal(result.status, 'merged', JSON.stringify(result));
  assert.equal(result.title, '422-new');
  assert.deepEqual(records.get(result.sessionId).events.filter(e => e.type === 'assistant/message').map(e => e.data.message.content[0].text), ['base answer', 'peer1 answer', 'peer2 answer', 'external answer']);
  assert.equal(JSON.stringify(['base', 'peer1', 'peer2'].map(id => records.get(id))), originals);
  assert.equal((await (await request({ ...params, peerSessionIds: ['peer1', 'peer2'] })).json()).items[0].sessionId, result.sessionId);
  assert.equal((await request({ ...params, peerSessionIds: ['missing'] })).status, 404);
});

test('dedup preserves different replies, original repeats, and unmatched prompts', () => {
  const prompt = { role: 'user', text: 'Same question' };
  const answer = { role: 'assistant', text: 'Original answer' };
  const changed = { role: 'assistant', text: 'A different answer' };
  const pending = { role: 'user', text: 'Unanswered' };
  const combined = combineTranscripts([[prompt, answer, prompt, answer, pending], [prompt, answer, prompt, changed, pending]]);
  assert.equal(combined.duplicatesRemoved, 1);
  assert.deepEqual(combined.messages, [prompt, answer, prompt, answer, pending, prompt, changed, pending]);
  assert.equal(combined.truncated, false);
});

test('oversized selected sources are shortened without starving another source', async t => {
  const { home, records, registry, seed, request, options } = await importFixture(t, [sourceTask('422'), sourceTask('434')]);
  const workspace = await registry.create(home, 'Destination');
  await seed(workspace, 'target', '422');
  options.read = async task => ({ messages: [{ role: 'user', text: task.id }, { role: 'assistant', text: (task.id === '434' ? '中'.repeat(200000) : '') + `${task.id}-LATEST` }] });
  const { items: [result] } = await (await request({ workspaceId: workspace.id, mergeSessionId: 'target', ids: ['422', '434'] })).json();
  assert.equal(result.status, 'merged');
  assert.equal(result.truncated, true);
  const text = records.get(result.sessionId).events.filter(e => e.type === 'assistant/message').map(e => e.data.message.content[0].text);
  assert.ok(text.some(t => t.endsWith('422-LATEST')) && text.some(t => t.endsWith('434-LATEST')));
  assert.ok(Buffer.byteLength(text.join('')) <= 192 * 1024);
});

test('explicit merge requires exact target workspace membership and never writes a partial batch', async t => {
  const { home, records, registry, seed, request, options } = await importFixture(t, [sourceTask('a'), sourceTask('b')]);
  const workspace = await registry.create(home, 'Destination');
  const other = await registry.create(await mkdtemp(join(home, 'other-')), 'Destination');
  await seed(workspace, 'native', '422');
  await seed(other, 'foreign', '422');
  const params = { workspaceId: workspace.id, ids: ['a', 'b'] };
  for (const mergeSessionId of ['foreign', 'missing']) {
    const response = await request({ ...params, mergeSessionId });
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'merge-target-not-found' });
  }
  assert.equal((await request({ ...params, mergeSessionId: '' })).status, 400);
  assert.equal((await request({ mode: 'independent', ids: params.ids, mergeSessionId: 'native' })).status, 400);
  const read = options.read;
  options.read = async task => {
    if (task.id === 'b') throw new Error('test source failure');
    return read(task);
  };
  const { items } = await (await request({ ...params, mergeSessionId: 'native' })).json();
  assert.deepEqual(items.map(item => [item.id, item.status, item.reason]), [['a', 'failed', 'read-failed'], ['b', 'failed', 'read-failed']]);
  assert.equal(records.size, 2);
});

test('destination history exceeding the read bound fails without writing a session', async t => {
  const { home, records, registry, seed, request } = await importFixture(t, [sourceTask('a')]);
  const workspace = await registry.create(home, 'Destination');
  await seed(workspace, 'native-1', 'Build tools');
  records.get('native-1').sizeBytes = 17 * 1024 * 1024;
  const { items: [a] } = await (await request({ workspaceId: workspace.id, ids: ['a'] })).json();
  assert.equal(a.status, 'failed');
  assert.equal(a.reason, 'destination-history-limit');
  assert.equal(records.size, 1);
});
