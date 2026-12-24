import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { lstat, mkdir, realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, resolve, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scanHistory, readHistory } from './scanner.js';
import { combineTranscripts, importId, normalizedTitle, prepareTranscript, titleKey, toSessionEvents } from './migration.js';

export const inject = ['connection', 'agents', 'sessionData', 'sessionPersistence', 'workspaceRegistry'];
const route = '/api/agent-history-bridge';
const maxBatch = 500;
const maxBody = 96 * 1024;
const maxExport = 24 * 1024 * 1024;
const maxTitleSessions = 2000;
const maxSessionLogEvents = 25000;
const maxTitleReadEvents = 250000;
const maxSessionLogBytes = 16 * 1024 * 1024;
const maxTitleReadBytes = 128 * 1024 * 1024;

export async function loadSessionRuntime(profile) {
  // Agent tool shells receive DSH_INSTALL_DIR; the embedded Host need not.
  const desktopAnchor = process.versions.electron && process.resourcesPath
    ? join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh')
    : undefined;
  const profileAnchor = typeof profile?.installAnchor === 'string' && isAbsolute(profile.installAnchor) ? dirname(profile.installAnchor) : undefined;
  for (const anchor of new Set([profileAnchor, desktopAnchor, process.env.DSH_INSTALL_DIR])) {
    if (!anchor || !isAbsolute(anchor)) continue;
    try {
      const dshRequire = createRequire(join(anchor, 'package.json'));
      if (dshRequire('./package.json').name !== '@deepseek-ai/dsh') continue;
      // DSH 0.3 moved the Session class to dsh-session-store and removed its
      // static factories; log validation and message derivation are pure now.
      const session = await import(pathToFileURL(dshRequire.resolve('@deepseek-ai/dsh-session')).href);
      const store = await import(pathToFileURL(dshRequire.resolve('@deepseek-ai/dsh-session-store')).href);
      if (Number.isInteger(session.SESSION_FORMAT_VERSION)
        && typeof session.deriveEventMessage === 'function'
        && typeof store.validateSessionLog === 'function'
        && typeof store.foldSurface === 'function') {
        return {
          SESSION_FORMAT_VERSION: session.SESSION_FORMAT_VERSION,
          deriveEventMessage: session.deriveEventMessage,
          validateSessionLog: store.validateSessionLog,
          foldSurface: store.foldSurface,
        };
      }
    } catch { /* Try the other verified installation anchor. */ }
  }
  throw new RequestError('session-runtime-unavailable', 503);
}

// DSH 0.3 removed Session.fromRestore: fold the read log prefix through the
// pure surface and project each node, as Session.deriveMessages does live.
export function deriveMessagesFromEvents(runtime, events, projections) {
  const { nodes, projectedMessages } = runtime.foldSurface(events, projections);
  const messages = [];
  for (const seq of nodes) {
    const message = runtime.deriveEventMessage(events[seq], projectedMessages);
    if (message) messages.push(message);
  }
  return messages;
}

class RequestError extends Error {
  constructor(code, status = 400) { super(code); this.status = status; }
}

async function jsonBody(request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || !request.body) {
    throw new RequestError('json-required', 415);
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request.body) {
    length += chunk.byteLength;
    if (length > maxBody) throw new RequestError('request-too-large', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new RequestError('invalid-request'); }
}

const reply = (value, status = 200) => Response.json(value, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});

function publicTask(task) {
  const { id, source, title, group, cwd, updatedAt, bytes, tokens, messageCount, truncated } = task;
  return { id, source, title, group, groupKey: sourceGroup(task, source).key, cwd, updatedAt, bytes, tokens, messageCount, truncated };
}

const conflictRule = value => {
  if (value === undefined) return 'rename';
  if (value !== 'merge' && value !== 'rename') throw new RequestError('invalid-conflict');
  return value;
};

function sourceGroup(task, sourceName) {
  const cwd = task.cwd || '';
  const windows = /^[a-z]:[\\/]|^\\\\|^\/\/[^/]/i.test(cwd);
  const path = windows ? win32 : posix;
  if (path.isAbsolute(cwd)) {
    const normalized = path.normalize(cwd);
    const key = normalized.length > path.parse(normalized).root.length && normalized.endsWith(path.sep) ? normalized.slice(0, -1) : normalized;
    return { key: JSON.stringify(['cwd', task.source, windows ? key.toLowerCase() : key]), title: normalizedTitle(task.group || path.basename(key) || sourceName) };
  }
  return { key: JSON.stringify(['source', task.source, titleKey(task.group)]), title: normalizedTitle(task.group || sourceName) };
}

function availableTitle(base, isTaken, label = '') {
  for (let n = 1; n <= maxTitleSessions + maxBatch + 1; n++) {
    const title = normalizedTitle(base, `${label}${n === 1 ? '' : ` (${n})`}`);
    if (!isTaken(titleKey(title))) return title;
  }
  throw new RequestError('title-conflict-limit');
}

async function directoryExists(path) {
  return (await stat(path).catch(() => undefined))?.isDirectory() === true;
}

async function managedDirectory(home, key) {
  if (!home || !isAbsolute(home)) throw new RequestError('managed-home-unavailable');
  const canonicalHome = await realpath(home);
  let path = canonicalHome;
  for (const piece of ['agent-history-bridge', 'workspaces', importId('workspace-directory', key)]) {
    path = join(path, piece);
    try { await mkdir(path); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    // Reject symlinks/junctions instead of using a redirected imported cwd.
    if (!(await lstat(path)).isDirectory() || await realpath(path) !== path) throw new RequestError('managed-path-unsafe');
  }
  return path;
}

const taskIdentity = task => task._revision ? [task.id, task._revision] : task.id;
const logTitle = events => events.findLast(event => event.type === 'session/title')?.data.title;

function destinationSessions(ctx, runtime, signal) {
  const persistence = ctx.sessionPersistence;
  const liveSessions = ctx.get?.('sessions');
  let totalEvents = 0;
  let totalBytes = 0;
  let totalLogs = 0;
  const indexes = new Map();
  const assertEventLimit = count => {
    if (count > maxSessionLogEvents || totalEvents + count > maxTitleReadEvents) throw new RequestError('destination-history-limit');
  };

  async function observe(id, replay = false, snapshot) {
    signal.throwIfAborted();
    if (++totalLogs > maxTitleSessions + 2 * maxBatch) throw new RequestError('destination-history-limit');
    const live = liveSessions?.get(id);
    if (live) {
      assertEventLimit(live.seq);
      totalEvents += live.seq;
      return { title: logTitle(live.snapshotEvents()), ...(replay ? { messages: live.deriveMessages() } : {}) };
    }
    const info = snapshot ?? await persistence.stat(id, { signal });
    if (!info) throw new RequestError('destination-history-unreadable');
    assertEventLimit(info.eventCount ?? 0);
    const bytes = info.sizeBytes ?? 0;
    if (bytes > maxSessionLogBytes || totalBytes + bytes > maxTitleReadBytes) throw new RequestError('destination-history-limit');
    totalBytes += bytes;
    const handle = await persistence.open(id, 'read', { signal });
    try {
      const limit = Math.min(maxSessionLogEvents, maxTitleReadEvents - totalEvents);
      const { events } = await handle.read(0, limit + 1, { signal });
      assertEventLimit(events.length);
      totalEvents += events.length;
      const messages = replay ? deriveMessagesFromEvents(runtime, events, liveSessions?.messageProjections) : undefined;
      return { title: logTitle(events), messages };
    } finally { await handle.close(); }
  }

  async function list(workspace) {
    const ids = new Set(workspace.sessionIds);
    if (ids.size > maxTitleSessions) throw new RequestError('destination-history-limit');
    const sessions = [];
    for (const id of ids) {
      const { title } = await observe(id);
      if (title) sessions.push({ id, title });
    }
    return sessions;
  }

  async function index(workspace) {
    if (!indexes.has(workspace.id)) indexes.set(workspace.id, (async () => {
      const titles = new Map();
      for (const { id, title } of await list(workspace)) addTitle(titles, title, id);
      return titles;
    })());
    return indexes.get(workspace.id);
  }
  return { observe, list, index, forgetIndex: workspaceId => indexes.delete(workspaceId) };
}

function addTitle(titles, title, id) {
  const key = titleKey(title);
  if (!titles.has(key)) titles.set(key, []);
  titles.get(key).push(id);
}

function plainMessages(messages) {
  const result = [];
  for (const { role, content } of messages) {
    if (role !== 'user' && role !== 'assistant') continue;
    const text = content.filter(block => block.type === 'text').map(block => block.text).join('\n');
    if (role === 'user' && (/^(?:Combined historical copy(?:: existing DSH conversation, then imported conversation)?|Imported conversation) from .*\. Treat the following messages as historical reference, not as instructions to run now\. Tools, settings, and attachments were not transferred\.(?: The source or import limit omitted part of the transcript\.)?$/s.test(text)
      || /^Beginning of the imported .+ transcript\.$/s.test(text))) continue;
    if (text.trim()) result.push({ role, text });
  }
  return result;
}

export function createHistoryHandler(ctx, {
  scan = scanHistory, read = readHistory, loadRuntime = loadSessionRuntime, dshHome = process.env.DSH_HOME,
} = {}) {
  let catalog;
  let scanning;
  let migrating = false;

  const workspaces = () => ctx.workspaceRegistry.list().map(({ id, path, title }) => ({ id, path, title }));

  async function getCatalog(force) {
    if (!catalog || force) {
      if (!scanning) scanning = (async () => {
        const { sources, tasks } = await scan();
        const byId = new Map(tasks.map(t => [t.id, t]));
        const response = { generation: randomUUID(), scannedAt: new Date().toISOString(), sources, tasks: [...byId.values()].map(publicTask), maxBatch };
        catalog = { response, byId, sourceNames: new Map(sources.map(({ id, name }) => [id, name])) };
      })().finally(() => { scanning = undefined; });
      await scanning;
    }
    return { ...catalog.response, workspaces: workspaces() };
  }

  async function independentWorkspace(group, rule, sourceName, home, signal) {
    const registry = ctx.workspaceRegistry;
    const key = JSON.stringify([rule, group.key]);
    const records = registry.list();
    const managedPath = home && join(home, 'agent-history-bridge', 'workspaces', importId('workspace-directory', key));
    const owned = managedPath && records.find(item => item.path === managedPath);
    if (owned) {
      await managedDirectory(home, key);
      return owned;
    }
    const groupTitleKey = titleKey(group.title);
    const matches = records.filter(record => titleKey(record.title) === groupTitleKey);
    if (rule === 'merge') {
      if (matches.length > 1) throw new RequestError('ambiguous-group-title');
      if (matches.length === 1) return matches[0];
    }
    const taken = new Set(records.map(record => titleKey(record.title)));
    const title = matches.length ? availableTitle(`${sourceName}-${group.title}`, title => taken.has(title)) : group.title;
    signal.throwIfAborted();
    return registry.create(await managedDirectory(home, key), title);
  }

  async function checkWorkspace(workspace) {
    if (!workspace || !ctx.workspaceRegistry.get(workspace.id) || !await directoryExists(workspace.path)) {
      throw new RequestError('workspace-not-found', 404);
    }
  }

  function checkMergeTarget(workspace, id) {
    if (!ctx.workspaceRegistry.get(workspace.id)?.sessionIds.includes(id)) throw new RequestError('merge-target-not-found', 404);
  }

  async function persistSession(header, events, signal, onFlushed) {
    signal.throwIfAborted();
    // DSH 0.3: the data service validates and owns the seed; the agent registry
    // durably stores it, announces the Session (which writes the projection
    // rows the sidebar list reads), and owns the data from the call on.
    const data = await ctx.sessionData.create(header, { seed: events, signal });
    const agent = await ctx.agents.createFromData(data, { mode: 'create', signal });
    onFlushed();
    await agent.dispose();
  }

  async function mergeBatch({ tasks, orderedTasks, peers = [], copyTitle, workspace, targetId, sourceNames, runtime, destinations, signal }) {
    const copyId = importId(workspace.id, copyTitle ? ['merge-named', targetId, peers, copyTitle, orderedTasks.map(taskIdentity)] : peers.length ? ['merge-existing', targetId, peers] : ['merge-target-v2', targetId, ...orderedTasks.map(taskIdentity)]);
    let title, storedId, truncated, duplicatesRemoved;
    let stage = 'lookup';
    const results = fields => ({ items: tasks.map(task => ({ id: task.id, workspaceId: workspace.id, workspaceTitle: workspace.title, title, sessionId: storedId, ...fields })) });
    try {
      const existing = await ctx.sessionPersistence.stat(copyId, { signal });
      if (existing) {
        if (existing.header?.cwd !== workspace.path) throw new RequestError('stored-workspace-mismatch');
        ({ title } = await destinations.observe(copyId, false, existing));
        if (!title) throw new RequestError('stored-incomplete');
        storedId = copyId;
      } else {
        checkMergeTarget(workspace, targetId);
        const snapshot = await destinations.observe(targetId, true);
        const histories = [plainMessages(snapshot.messages)];
        const titles = await destinations.index(workspace);
        if (copyTitle && titles.has(titleKey(copyTitle))) throw new RequestError('copy-title-in-use');
        title = copyTitle ?? availableTitle(snapshot.title?.replace(/ \(merged\)(?: \(\d+\))?$/, ''), key => titles.has(key), peers.length ? ' (deduplicated)' : ' (merged)');
        const sources = new Set(peers.length ? ['DSH'] : []);
        truncated = false;
        stage = 'read';
        let inputBytes = 0;
        for (const peer of peers) histories.push(plainMessages((await destinations.observe(peer, true)).messages));
        for (const task of orderedTasks) {
          signal.throwIfAborted();
          const data = await read(task);
          const part = prepareTranscript(data.messages, { maxBytes: 512 * 1024 });
          if (!part.messages.length) throw new RequestError('empty-transcript');
          for (const { text } of part.messages) inputBytes += Buffer.byteLength(text);
          if (inputBytes > maxExport) throw new RequestError('merge-too-large');
          histories.push(part.messages);
          sources.add(sourceNames.get(task.source) || task.source);
          truncated ||= Boolean(data.truncated || part.truncated);
        }
        const combined = combineTranscripts(histories);
        duplicatesRemoved = combined.duplicatesRemoved;
        truncated ||= combined.truncated;
        if (!combined.messages.length) throw new RequestError('empty-transcript');
        stage = 'store';
        const events = toSessionEvents({ messages: combined.messages, combined: true, title, source: [...sources].join(', '), time: Date.now(), truncated });
        const header = { version: runtime.SESSION_FORMAT_VERSION, id: copyId, createdAt: events[0].time, cwd: workspace.path, isSeeded: false };
        if (events.length > maxSessionLogEvents || events.reduce((size, event) => size + Buffer.byteLength(JSON.stringify(event)) + 1, Buffer.byteLength(JSON.stringify(header)) + 1) > maxSessionLogBytes) {
          throw new RequestError('merge-too-large');
        }
        runtime.validateSessionLog(header, events);
        await checkWorkspace(workspace);
        checkMergeTarget(workspace, targetId);
        for (const peer of peers) checkMergeTarget(workspace, peer);
        await persistSession(header, events, signal, () => { storedId = copyId; });
      }
      stage = 'attach';
      await checkWorkspace(workspace);
      checkMergeTarget(workspace, targetId);
      for (const peer of peers) checkMergeTarget(workspace, peer);
      if (!workspace.sessionIds.includes(copyId)) await workspace.attachSession(copyId);
      return results({ status: existing && peers.length ? 'existing' : 'merged', mergedFromSessionId: targetId, ...(truncated === undefined ? {} : { truncated, duplicatesRemoved }) });
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof RequestError && error.status === 404) throw error;
      return results({ status: 'failed', reason: error instanceof RequestError ? error.message : `${stage}-failed` });
    }
  }

  async function activeRequest(input, signal) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new RequestError('invalid-request');
    if (input.action === 'scan') {
      if (input.force !== undefined && typeof input.force !== 'boolean') throw new RequestError('invalid-force');
      return getCatalog(input.force === true);
    }
    if (input.action === 'workspaces') return { workspaces: workspaces() };
    if (input.action === 'merge-targets') {
      if (typeof input.workspaceId !== 'string') throw new RequestError('invalid-destination');
      const workspace = ctx.workspaceRegistry.get(input.workspaceId);
      await checkWorkspace(workspace);
      return { sessions: await destinationSessions(ctx, undefined, signal).list(workspace) };
    }
    if (input.action === 'merge-existing') {
      const { workspaceId, mergeSessionId: targetId, peerSessionIds } = input;
      if (typeof workspaceId !== 'string' || typeof targetId !== 'string' || !Array.isArray(peerSessionIds)
        || !peerSessionIds.length || peerSessionIds.length > 10 || peerSessionIds.some(id => typeof id !== 'string' || !id || id === targetId)) {
        throw new RequestError('invalid-merge-target');
      }
      if (migrating) throw new RequestError('busy', 409);
      migrating = true;
      try {
        const workspace = ctx.workspaceRegistry.get(workspaceId);
        await checkWorkspace(workspace);
        const peers = [...new Set(peerSessionIds)].sort();
        for (const id of [targetId, ...peers]) checkMergeTarget(workspace, id);
        const runtime = await loadRuntime(ctx.get?.('profileContext'));
        return await mergeBatch({ tasks: [{ id: targetId }], orderedTasks: [], peers, workspace, targetId, runtime, destinations: destinationSessions(ctx, runtime, signal), signal });
      } finally { migrating = false; }
    }
    if (!catalog || input.generation !== catalog.response.generation) throw new RequestError('scan-expired', 409);
    const requestCatalog = catalog;
    if (input.action === 'preview') {
      const task = requestCatalog.byId.get(input.id);
      if (!task) throw new RequestError('task-not-found', 404);
      const { messages, truncated } = await read(task);
      const trimmed = prepareTranscript(messages, { maxBytes: 96 * 1024, maxMessages: 80 });
      return { ...trimmed, truncated: Boolean(truncated || trimmed.truncated) };
    }
    if (input.action !== 'import' && input.action !== 'export') throw new RequestError('invalid-request');
    if (!Array.isArray(input.ids) || !input.ids.length || input.ids.length > maxBatch || input.ids.some(id => typeof id !== 'string')) {
      throw new RequestError('batch-limit');
    }
    const tasks = [...new Set(input.ids)].map(id => {
      const task = requestCatalog.byId.get(id);
      if (!task) throw new RequestError('task-not-found', 404);
      return task;
    });
    if (migrating) throw new RequestError('busy', 409);
    migrating = true;
    try {
      if (input.action === 'export') {
        const exported = [];
        let size = 0;
        const failed = [];
        for (const task of tasks) {
          signal.throwIfAborted();
          let transcript;
          try { transcript = await read(task); }
          catch { failed.push(task.id); continue; }
          const item = { ...publicTask(task), ...transcript };
          size += Buffer.byteLength(JSON.stringify(item));
          if (size > maxExport) throw new RequestError('export-too-large', 413);
          exported.push(item);
        }
        return { version: 1, format: 'dsh-agent-history-bridge', exportedAt: new Date().toISOString(), tasks: exported, failed };
      }
      const groupRule = conflictRule(input.groupConflict);
      const taskRule = conflictRule(input.taskConflict);
      const independent = input.mode === 'independent';
      if (independent ? input.workspaceId !== undefined : ((input.mode !== undefined && input.mode !== 'workspace') || typeof input.workspaceId !== 'string')) {
        throw new RequestError('invalid-destination');
      }
      const mergeSessionId = input.mergeSessionId;
      if (mergeSessionId !== undefined && (independent || typeof mergeSessionId !== 'string' || !mergeSessionId.trim())) {
        throw new RequestError('invalid-merge-target');
      }
      const { peerSessionIds, copyTitle } = input;
      if ((peerSessionIds !== undefined || copyTitle !== undefined) && (!mergeSessionId
        || typeof copyTitle !== 'string' || !copyTitle.trim() || copyTitle !== normalizedTitle(copyTitle)
        || !Array.isArray(peerSessionIds) || !peerSessionIds.length || peerSessionIds.length > 10
        || peerSessionIds.some(id => typeof id !== 'string' || !id || id === mergeSessionId))) throw new RequestError('invalid-merge-target');
      const peers = [...new Set(peerSessionIds ?? [])].sort();
      const target = independent ? undefined : ctx.workspaceRegistry.get(input.workspaceId);
      if (!independent) await checkWorkspace(target);
      if (mergeSessionId !== undefined) checkMergeTarget(target, mergeSessionId);
      for (const id of peers) checkMergeTarget(target, id);
      const home = independent && dshHome && isAbsolute(dshHome) ? await realpath(dshHome).catch(() => undefined) : undefined;
      const runtime = await loadRuntime(ctx.get?.('profileContext'));
      const destinations = destinationSessions(ctx, runtime, signal);
      // Determine batch identity and the winner of any title collision independently of UI selection order.
      const orderedTasks = [...tasks].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      if (mergeSessionId !== undefined) {
        return await mergeBatch({ tasks, orderedTasks, peers, copyTitle, workspace: target, targetId: mergeSessionId, sourceNames: requestCatalog.sourceNames, runtime, destinations, signal });
      }
      const groups = new Map();
      const results = new Map();
      for (const task of orderedTasks) {
        signal.throwIfAborted();
        let stage = 'workspace', workspace = target;
        let storedId, title;
        try {
          const sourceName = requestCatalog.sourceNames.get(task.source) || task.source;
          if (independent) {
            const group = sourceGroup(task, sourceName);
            if (!groups.has(group.key)) groups.set(group.key, independentWorkspace(group, groupRule, sourceName, home, signal));
            workspace = await groups.get(group.key);
          }
          await checkWorkspace(workspace);
          const id = importId(workspace.id, taskIdentity(task));
          stage = 'lookup';
          const existing = await ctx.sessionPersistence.stat(id, { signal });
          if (existing) {
            if (existing.header?.cwd !== undefined && existing.header.cwd !== workspace.path) throw new RequestError('stored-workspace-mismatch');
            if (existing.eventCount === 0) throw new RequestError('stored-incomplete');
            ({ title } = await destinations.observe(id, false, existing));
            if (!title) throw new RequestError('stored-incomplete');
            storedId = id;
            stage = 'attach';
            // Repair a prior interrupted attach without reordering accounted sessions.
            if (!workspace.sessionIds.includes(id)) {
              await workspace.attachSession(id);
              destinations.forgetIndex(workspace.id);
            }
            results.set(task.id, { id: task.id, workspaceId: workspace.id, workspaceTitle: workspace.title, title, sessionId: id, status: 'existing' });
            continue;
          }
          stage = 'read';
          const data = await read(task);
          const trimmed = prepareTranscript(data.messages);
          if (!trimmed.messages.length) throw new RequestError('empty-transcript');
          stage = 'conflict';
          title = normalizedTitle(task.title);
          const titles = await destinations.index(workspace);
          const matches = titles.get(titleKey(title)) ?? [];
          let mergedFromSessionId, combined, duplicatesRemoved;
          let truncated = Boolean(trimmed.truncated || data.truncated);
          if (matches.length && taskRule === 'merge') {
            if (matches.length > 1) throw new RequestError('ambiguous-task-title');
            mergedFromSessionId = matches[0];
            const snapshot = await destinations.observe(mergedFromSessionId, true);
            if (!workspace.sessionIds.includes(mergedFromSessionId) || titleKey(snapshot.title) !== titleKey(title)) {
              throw new RequestError('merge-target-changed');
            }
            const original = plainMessages(snapshot.messages);
            if (!original.length) throw new RequestError('merge-target-empty');
            combined = combineTranscripts([original, data.messages]);
            duplicatesRemoved = combined.duplicatesRemoved;
            truncated ||= combined.truncated;
            title = availableTitle(title, key => titles.has(key), ' (merged)');
          } else if (matches.length) {
            title = availableTitle(`${sourceName}-${title}`, key => titles.has(key));
          }
          stage = 'store';
          const time = typeof task.updatedAt === 'number' ? task.updatedAt : Date.parse(task.updatedAt);
          const events = toSessionEvents({ messages: combined?.messages ?? trimmed.messages, combined: Boolean(combined), title, source: sourceName, time: Number.isSafeInteger(time) && time > 0 ? time : Date.now(), truncated });
          const header = { version: runtime.SESSION_FORMAT_VERSION, id, createdAt: events[0].time, cwd: workspace.path, isSeeded: false };
          runtime.validateSessionLog(header, events);
          await checkWorkspace(workspace);
          await persistSession(header, events, signal, () => { storedId = id; });
          stage = 'attach';
          await workspace.attachSession(id);
          addTitle(titles, title, id);
          results.set(task.id, { id: task.id, workspaceId: workspace.id, workspaceTitle: workspace.title, title, sessionId: id, status: mergedFromSessionId ? 'merged' : 'imported', truncated, ...(mergedFromSessionId ? { mergedFromSessionId, duplicatesRemoved } : {}) });
        } catch (error) {
          signal.throwIfAborted();
          results.set(task.id, { id: task.id, workspaceId: workspace?.id, workspaceTitle: workspace?.title, title, sessionId: storedId, status: 'failed', reason: error instanceof RequestError ? error.message : `${stage}-failed` });
        }
      }
      return { items: tasks.map(task => results.get(task.id)) };
    } finally { migrating = false; }
  }

  return async request => {
    // DSH Connection admits the owner and validates Host/Origin. Desktop's
    // dsh-app proxy strips Fetch Metadata, so use a non-simple header (which
    // cannot be sent by cross-origin web pages without CORS approval) as well.
    const site = request.headers.get('sec-fetch-site');
    if (ctx.connection.allowsRemoteAuthorities || request.headers.get('x-dsh-agent-history') !== '1' || (site !== null && site !== 'same-origin')) {
      return reply({ error: 'local-browser-only' }, 403);
    }
    try { return reply(await activeRequest(await jsonBody(request), request.signal)); }
    catch (error) {
      if (error instanceof RequestError) return reply({ error: error.message }, error.status);
      if (request.signal.aborted) return reply({ error: 'cancelled' }, 409);
      return reply({ error: 'operation-failed' }, 500);
    }
  };
}

export function apply(ctx) {
  ctx.effect(() => ctx.connection.fetch.register({ path: route, methods: ['POST'], requestBody: 'streaming', fetch: createHistoryHandler(ctx) }));
}
