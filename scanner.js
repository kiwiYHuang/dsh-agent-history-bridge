import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { createZstdDecompress } from 'node:zlib';
const MAX_FILE = 40 * 1024 * 1024;
const MAX_SOURCE_BYTES = 340 * 1024 * 1024;
const TASKS = 600;
const MAX_TEXT = 2 * 1024 * 1024;
const WORKBUDDY_MAX_FILE = 16 * 1024 * 1024 * 1024;
const WORKBUDDY_TAIL = 32 * 1024 * 1024;
const contentTypes = new Set(['text', 'Text', 'input_text', 'output_text']);
const text = x => typeof x === 'string' ? x : Array.isArray(x) ? x.map(b => typeof b === 'string' ? b : contentTypes.has(b?.type) && typeof b.text === 'string' ? b.text : '').filter(Boolean).join('\n') : '';
const isChatRole = role => role === 'user' || role === 'assistant';
const json = raw => { try { return JSON.parse(raw); } catch { return undefined; } };
const stamp = x => typeof x === 'number' ? x : Date.parse(x);
const collapse = (v, max = 140) => typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, max) : '';
const displayPath = p => typeof p === 'string' && p.length < 2048 ? p : '';
const directoryName = p => p?.replace(/[/\\]+$/, '').split(/[/\\]/).pop();
const workbuddyRevision = (title, messages) => createHash('sha256').update(JSON.stringify([title, messages])).digest('hex');
const rowId = (agent, id) => `${agent}-${createHash('sha256').update(id).digest('hex').slice(0, 40)}`;
const track = v => typeof v === 'string' && v && v.length <= 2048 ? v : '';
const dataDir = (v, fallback) => typeof v === 'string' && isAbsolute(v) ? v : fallback;

function cleanUser(value, source) {
  if (['workbuddy', 'codebuddy'].includes(source)) {
    const userQuery = value.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/i);
    if (userQuery) return userQuery[1].trim();
    if (/Do not create a new automation for any trigger time/i.test(value)) {
      const marker = /(?:User query|用户请求|使用者請求)\s*[:：]\s*([\s\S]+)/i.exec(value);
      if (marker) return marker[1].trim();
    }
  }
  if (/^\s*(?:# AGENTS\.md instructions for|<environment_context>|<system-reminder>|<local-command-(?:caveat|stdout)>|<command-name>|<permissions instructions>|<user_terminal_)/i.test(value)) return '';
  return value.trim();
}
function accumulator(source) {
  const messages = [];
  let bytes = 0;
  let dropped = false;
  function push(role, content) {
    if (!isChatRole(role)) return;
    let value = text(content);
    value = role === 'user' ? cleanUser(value, source) : value.trim();
    if (!value) return;
    let size = Buffer.byteLength(value);
    if (size > MAX_TEXT) {
      const b = Buffer.from(value);
      let i = b.length - MAX_TEXT;
      while ((b[i] & 0xC0) === 0x80) i++;
      value = b.subarray(i).toString();
      size = Buffer.byteLength(value); dropped = true;
    }
    if (messages.at(-1)?.role === role && messages.at(-1)?.text === value) return;
    messages.push({ role, text: value, size }); bytes += size;
    while (bytes > MAX_TEXT || messages.length > 5000) { bytes -= messages.shift().size; dropped = true; }
  }
  return { push, result(extra = false) { return { messages: messages.map(({ role, text }) => ({ role, text })), bytes, truncated: dropped || extra }; } };
}
async function dirExists(path) { return (await lstat(path).catch(() => undefined))?.isDirectory() === true; }
async function safeFile(root, file, max = MAX_FILE) {
  const rel = relative(root, file);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return;
  const st = await lstat(file).catch(() => undefined);
  if (!st?.isFile() || st.isSymbolicLink() || st.size > max) return;
  const canonical = await realpath(file).catch(() => undefined);
  const norm = s => process.platform === 'win32' ? s.toLowerCase() : s;
  if (!canonical || norm(canonical) !== norm(resolve(file))) return;
  return st;
}
async function filesUnder(root, depth, matches, maxFile = MAX_FILE) {
  if (!await dirExists(root)) return [];
  let visited = 0;
  const found = [];
  try { if (relative(resolve(root), await realpath(root))) return []; } catch { return []; }
  async function visit(path, level) {
    if (visited >= 12000) return;
    let dir;
    try { dir = await readdir(path, { withFileTypes: true }); } catch { return; }
    for (const entry of dir) {
      if (++visited > 12000) return;
      if (entry.isSymbolicLink()) continue;
      const next = join(path, entry.name);
      if (entry.isDirectory() && level > 0) {
        if (/^(?:node_modules|\.git|subagents|tool-results|chunks)$/i.test(entry.name)) continue;
        await visit(next, level - 1);
      } else if (entry.isFile() && matches(entry.name, next)) {
        const st = await safeFile(root, next, maxFile);
        if (st) found.push({ root, file: next, st });
      }
    }
  }
  await visit(root, depth);
  return found;
}

async function parseFile(source, ref) {
  const workbuddy = source === 'workbuddy';
  const st = await safeFile(ref.root, ref.file, workbuddy ? WORKBUDDY_MAX_FILE : MAX_FILE);
  const endSize = workbuddy && ref.snapshotBytes ? ref.snapshotBytes : st?.size;
  if (!st || !endSize || endSize > st.size) throw new Error('History file is unavailable');
  const primary = accumulator(source);
  const alternate = accumulator(source);
  let cwd = '', title = '', id = '', firstUser = '', updatedAt = 0;
  const tailStart = workbuddy && endSize > MAX_FILE ? endSize - WORKBUDDY_TAIL : 0;
  let oversized = tailStart > 0;
  const isCodex = source === 'codex';
  const pi = source === 'pi' ? { version: 0, entries: new Map(), leaf: '' } : null;
  const add = (bucket, role, content) => {
    if (!firstUser && role === 'user') firstUser = collapse(cleanUser(text(content), source));
    bucket.push(role, content);
  };
  const compressed = ref.file.endsWith('.zst');
  const stream = createReadStream(ref.file, { start: tailStart ? tailStart - 1 : 0, end: endSize - 1 });
  const decoded = compressed ? createZstdDecompress() : stream;
  if (compressed) { stream.on('error', error => decoded.destroy(error)); stream.pipe(decoded); }
  async function* lines() {
    const decoder = new StringDecoder('utf8');
    let buffer = '', decodedBytes = 0, discard = tailStart > 0;
    const lineLimit = 6 * 1024 * 1024;
    for await (const chunk of decoded) {
      if ((decodedBytes += chunk.length) > MAX_FILE) { oversized = true; return; }
      const decodedText = decoder.write(chunk);
      let from = 0;
      for (let i; (i = decodedText.indexOf('\n', from)) !== -1; from = i + 1) {
        if (!discard && buffer.length + i - from <= lineLimit) yield buffer + decodedText.slice(from, i);
        else oversized = true;
        discard = false;
        buffer = '';
      }
      if (!discard) {
        if (buffer.length + decodedText.length - from <= lineLimit) buffer += decodedText.slice(from);
        else { oversized = true; discard = true; buffer = ''; }
      }
    }
    const last = buffer + decoder.end();
    if (!discard && last) yield last;
  }
  try {
    for await (const line of lines()) {
      const o = json(line.replace(/^\uFEFF/, ''));
      if (!o || Array.isArray(o) || typeof o !== 'object') continue;
      const t = stamp(o.timestamp ?? o.created_at);
      if (Number.isFinite(t)) updatedAt = Math.max(updatedAt, t);
      if (isCodex) {
        const p = o.payload;
        if (!p || typeof p !== 'object') continue;
        if (o.type === 'session_meta') { cwd = displayPath(p.cwd) || cwd; id = track(p.id ?? p.session_id) || id; }
        if (o.type === 'event_msg') {
          if (p.type === 'user_message' || p.type === 'agent_message') add(primary, p.type === 'user_message' ? 'user' : 'assistant', p.message);
          if (p.type === 'item_completed') {
            if (p.item?.type === 'UserMessage') add(primary, 'user', p.item.content);
            else if (p.item?.type === 'AgentMessage') add(primary, 'assistant', p.item.content ?? p.item.text);
          }
        }
        if (o.type === 'response_item' && p.type === 'message') add(alternate, p.role, p.content);
      } else if (pi) {
        if (o.type === 'session' && !pi.version) {
          const version = o.version ?? 1;
          if (![1, 2, 3].includes(version) || !track(o.id)) break;
          pi.version = version;
          id = o.id;
          cwd = displayPath(o.cwd);
        } else if (pi.version) {
          if (o.type === 'session_info') title = collapse(o.name) || title;
          const role = o.type === 'message' ? o.message?.role : undefined;
          if (pi.version === 1) add(primary, role, o.message?.content);
          else if (track(o.id)) {
            if (pi.entries.size >= 30000) { oversized = true; break; }
            pi.entries.set(o.id, { parent: track(o.parentId), role, text: isChatRole(role) ? text(o.message.content) : '' });
            pi.leaf = o.id;
          }
        }
      } else if (source === 'antigravity') {
        if (o.type === 'USER_INPUT') add(primary, 'user', o.content);
        else if (o.type === 'PLANNER_RESPONSE') add(primary, 'assistant', o.content);
        cwd ||= displayPath(o.cwd ?? o.workspace_path);
      } else {
        cwd ||= displayPath(o.cwd);
        id ||= track(o.sessionId);
        if (o.type === 'custom-title' || o.type === 'ai-title') title = collapse(o.customTitle ?? o.aiTitle) || title;
        if (o.type === 'message' && isChatRole(o.role)) {
           const meta = o.providerData;
           if (!(workbuddy && o.role === 'user' && (meta?.isMeta === true || meta?.backgroundTaskNotification === true || meta?.isCompactInternal === true))) add(primary, o.role, o.content);
         }
        else if ((o.type === 'user' || o.type === 'assistant') && !o.isSidechain && !o.isMeta && !o.isCompactSummary && o.message?.role === o.type) add(primary, o.type, o.message.content);
      }
    }
  } catch (error) { if (!oversized) throw error; }
  finally { decoded.destroy(); if (compressed) stream.destroy(); }
  if (pi?.version >= 2) {
    const branch = [];
    const seen = new Set();
    let cursor = pi.leaf;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const entry = pi.entries.get(cursor);
      if (!entry) break;
      branch.push(entry);
      cursor = entry.parent;
    }
    if (cursor) oversized = true;
    for (const entry of branch.reverse()) add(primary, entry.role, entry.text);
  }
  const partial = oversized || (source === 'antigravity' && basename(ref.file) === 'transcript.jsonl');
  let transcript = primary.result(partial);
  if (isCodex && !transcript.messages.some(m => m.role === 'user')) transcript = alternate.result(partial);
  return { ...transcript, nativeId: id, title: title || firstUser, cwd, updatedAt: updatedAt || st.mtimeMs, fileBytes: endSize };
}

function publicSummary(source, id, parsed, ref) {
  const { title, cwd, updatedAt, fileBytes, bytes, messages, truncated } = parsed;
  const count = messages.reduce((total, m) => total + Math.ceil(m.text.length / 4) + Math.ceil((m.size ?? Buffer.byteLength(m.text)) / 12), 0);
  return { id: rowId(source, id), source, title: title || id.slice(0, 24), group: directoryName(cwd) || (source === 'antigravity' ? '' : ref.group || ''), cwd, updatedAt: Math.trunc(updatedAt), bytes: fileBytes ?? bytes, tokens: count, messageCount: messages.length, truncated, _ref: ref };
}

async function openDb(ref) {
  if (!await safeFile(ref.root, ref.file, 16 * 1024 * 1024 * 1024)) throw new Error('History database is unavailable');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(ref.file, { readOnly: true });
  db.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;');
  return db;
}
function openCodeTranscript(db, ref) {
  const out = accumulator('opencode');
  const messageSql = ref.modern
    ? `SELECT id,type AS role,substr(data,1,?) data FROM session_message WHERE session_id=? AND type IN ('user','assistant') ORDER BY seq DESC LIMIT 1501`
    : `SELECT id,NULL AS role,substr(data,1,?) data FROM message WHERE session_id=? ORDER BY time_created DESC,id DESC LIMIT 1501`;
  const partSql = ref.modern
    ? 'SELECT substr(data,1,?) data FROM session_part WHERE message_id=? AND session_id=? AND type=\'text\' ORDER BY ordinal LIMIT 120'
    : 'SELECT substr(data,1,?) data FROM part WHERE message_id=? AND session_id=? ORDER BY id LIMIT 120';
  const readParts = db.prepare(partSql);
  const chunk = 256 * 1024;
  const rows = [];
  let partial = false, consumed = 0;
  for (const r of db.prepare(messageSql).iterate(chunk, ref.nativeId)) {
    consumed += r.data.length;
    if (rows.length >= 1500 || consumed > 12 * 1024 * 1024) { partial = true; break; }
    rows.push(r);
  }
  for (const r of rows.reverse()) {
    if (r.data.length >= chunk) partial = true;
    const m = json(r.data);
    if (!m) continue;
    const role = r.role ?? m.role;
    if (!isChatRole(role)) continue;
    let content = text(m.text ?? m.content);
    if (!content) {
      const parts = readParts.all(32 * 1024, r.id, ref.nativeId);
      if (parts.length === 120 || parts.some(p => p.data.length >= 32 * 1024)) partial = true;
      content = parts.map(p => json(p.data)).filter(p => p?.type === 'text' && !p.synthetic && !p.ignored).map(p => text(p.text)).filter(Boolean).join('\n');
    }
    out.push(role, content);
  }
  return out.result(partial);
}
async function scanOpenCode(sources, tasks, home, env) {
  const dir = join(dataDir(env.XDG_DATA_HOME, join(home, '.local', 'share')), 'opencode');
  const file = dataDir(env.OPENCODE_DB, join(dir, 'opencode.db'));
  const ref = { root: dirname(file), file, kind: 'sqlite' };
  const found = (await lstat(file).catch(() => undefined))?.isFile();
  let count = 0, error = false;
  if (found) try {
    const db = await openDb(ref);
    try {
      const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row => row.name));
      for (const modern of [true, false]) {
        const table = modern ? 'session_v2' : 'session';
        if (![table, modern ? 'session_message' : 'message', modern ? 'session_part' : 'part'].every(n => tables.has(n))) continue;
        const rows = db.prepare(`SELECT id, title, directory, time_updated FROM ${table} ORDER BY time_updated DESC LIMIT ${TASKS}`).all();
        if (rows.length === TASKS) error = true;
        const seen = new Set(tasks.filter(t => t.source === 'opencode').map(t => t.id));
        for (const row of rows) {
          if (count >= TASKS) { error = true; break; }
          if (typeof row.id !== 'string' || seen.has(rowId('opencode', row.id))) continue;
          const detail = { ...ref, modern, nativeId: row.id };
          let result;
          try { result = openCodeTranscript(db, detail); } catch { error = true; continue; }
          if (!result.messages.some(m => m.role === 'user')) continue;
          tasks.push(publicSummary('opencode', row.id, { ...result, title: collapse(row.title), cwd: displayPath(row.directory), updatedAt: row.time_updated }, detail));
          count++;
          if (count % 20 === 0) await new Promise(resolve => setImmediate(resolve));
        }
      }
    } finally { db.close(); }
  } catch { error = true; }
  sources.push(sourceState('opencode', 'OpenCode', count, found, error));
}
async function workbuddyMetadata(root, candidates) {
  const ref = { root: dirname(root), file: join(dirname(root), 'workbuddy.db') };
  const metadata = new Map();
  if (!await safeFile(ref.root, ref.file, 512 * 1024 * 1024)) return metadata;
  try {
    const db = await openDb(ref);
    try {
      const schema = new Set(db.prepare('SELECT name FROM pragma_table_info(?)').all('sessions').map(row => row.name));
      if (!schema.has('id')) return metadata;
      const columns = ['cwd', 'title', 'custom_title', 'updated_at', 'last_activity_at', 'deleted_at'];
      const lookup = db.prepare(`SELECT ${columns.map(name => schema.has(name) ? `substr(${name},1,2048) AS ${name}` : `NULL AS ${name}`).join(', ')} FROM sessions WHERE id = ? LIMIT 1`);
      for (const id of new Set(candidates.map(entry => basename(entry.file).replace(/\.(?:jsonl|ndjson)$/i, '')))) {
        const row = lookup.get(id);
        if (row) metadata.set(id, row);
      }
    } finally { db.close(); }
  } catch { /* Older installs may only have transcript files. */ }
  return metadata;
}
function antigravityWorkspace(raw) {
  const uris = json(raw);
  if (!Array.isArray(uris)) return '';
  for (const uri of uris) {
    if (typeof uri !== 'string' || !/^file:\/\//i.test(uri) || /[\p{Cc}\\]/u.test(uri)) continue;
    try {
      const url = new URL(uri);
      if (url.hostname || url.search || url.hash || url.pathname.startsWith('//') || /%5c/i.test(url.pathname)) continue;
      const windows = /^\/[a-z](?::|%3a)\//i.test(url.pathname);
      const path = displayPath(fileURLToPath(url, { windows }));
      if (path && !/[\p{Cc}\p{Cf}]/u.test(path)) return path;
    } catch { /* Skip invalid URIs without probing the file system. */ }
  }
  return '';
}
async function antigravityMetadata(root, candidates) {
  const ref = { root: dirname(root), file: join(dirname(root), 'conversation_summaries.db') };
  const metadata = new Map();
  let count = 0;
  if (!await safeFile(ref.root, ref.file, MAX_FILE)) return { metadata, count };
  try {
    const db = await openDb(ref);
    try {
      if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'conversation_summaries' AND type = 'table'").get()) return { metadata, count };
      const columnsInfo = db.prepare('SELECT name, pk FROM pragma_table_info(?)').all('conversation_summaries');
      if (!columnsInfo.some(column => column.name === 'conversation_id' && column.pk === 1)) return { metadata, count };
      const schema = new Set(columnsInfo.map(row => row.name));
      count = db.prepare('SELECT count(*) AS count FROM conversation_summaries').get().count;
      const columns = [['title', 2048], ['workspace_uris', 16 * 1024], ['last_modified_time', 128]];
      const lookup = db.prepare(`SELECT ${columns.map(([name, max]) => schema.has(name) ? `substr(${name},1,${max}) AS ${name}` : `NULL AS ${name}`).join(', ')} FROM conversation_summaries WHERE conversation_id = ? LIMIT 1`);
      for (const id of new Set(candidates.map(entry => relative(root, entry.file).split(sep)[0]))) {
        const row = lookup.get(id);
        if (row) metadata.set(id, row);
      }
    } finally { db.close(); }
  } catch { /* Plaintext history remains available without the metadata index. */ }
  return { metadata, count };
}
function sourceState(id, name, count, found, partial) {
  const status = count ? partial ? 'partial' : 'ready' : found ? 'unsupported' : 'not-found';
  return { id, name, count, status };
}

export async function scanHistory({ home = homedir(), env = process.env } = {}) {
  const claude = dataDir(env.CLAUDE_CONFIG_DIR, join(home, '.claude'));
  const codex = dataDir(env.CODEX_HOME, join(home, '.codex'));
  const wb = ['.workbuddy', '.workbuddy-ai'].map(n => join(home, n, 'projects'));
  const cb = join(dataDir(env.CODEBUDDY_CONFIG_DIR, join(home, '.codebuddy')), 'projects');
  const agNames = ['antigravity', 'antigravity-ide', 'antigravity-cli'];
  const ag = agNames.map(n => join(home, '.gemini', n, 'brain'));
  const sources = [], tasks = [];
  const configured = [
    ['claude', 'Claude Code', [join(claude, 'projects')], 1, n => /\.jsonl$/i.test(n), []],
    ['codex', 'Codex', [join(codex, 'sessions'), join(codex, 'archived_sessions')], 3, n => /^rollout-.*\.jsonl(?:\.zst)?$/i.test(n), []],
    ['antigravity', 'Antigravity', ag, 3, (n, f) => /^transcript(?:_full)?\.jsonl$/.test(n) && basename(dirname(f)) === 'logs' && basename(dirname(dirname(f))) === '.system_generated', agNames.map(n => join(home, '.gemini', n))],
    ['workbuddy', 'WorkBuddy', wb, 1, n => /\.(?:jsonl|ndjson)$/i.test(n) && !/\.file-rollback\.ndjson$/i.test(n), []],
    ['pi', 'Pi', [join(dataDir(env.PI_CODING_AGENT_DIR, join(home, '.pi', 'agent')), 'sessions')], 1, n => /\.jsonl$/i.test(n), []],
    ['codebuddy', 'CodeBuddy', [cb], 1, n => /\.(?:jsonl|ndjson)$/i.test(n), [join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'CodeBuddy CN'), join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'CodeBuddy')]],
  ];
  for (const [source, name, roots, depth, matches, detectedRoots] of configured) {
    const batches = await Promise.all(roots.map(root => filesUnder(root, depth, matches, source === 'workbuddy' ? WORKBUDDY_MAX_FILE : MAX_FILE)));
    let candidates = batches.flat();
    const metadata = source === 'workbuddy' ? new Map(await Promise.all(roots.map(async (root, i) => [root, await workbuddyMetadata(root, batches[i])]))) : null;
    let agMetadata;
    if (source === 'antigravity') {
      agMetadata = new Map(await Promise.all(roots.map(async (root, i) => [root, await antigravityMetadata(root, batches[i])])));
      const preferred = new Map();
      for (const entry of candidates) {
        const key = dirname(entry.file);
        if (!preferred.has(key) || basename(entry.file) === 'transcript_full.jsonl') preferred.set(key, entry);
      }
      candidates = [...preferred.values()];
    }
    candidates.sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
    const found = candidates.length > 0 || (await Promise.all([...roots, ...detectedRoots].map(dirExists))).some(Boolean);
    let count = 0, scanned = 0, partial = false;
    let summarized = 0;
    const seen = new Set();
    for (const { root, file, st } of candidates) {
      if (count >= TASKS || scanned >= MAX_SOURCE_BYTES) { partial = true; break; }
      const rel = relative(root, file).split(sep);
      const stem = basename(file).replace(/\.(?:jsonl(?:\.zst)?|ndjson)$/i, '');
      const row = metadata?.get(root)?.get(stem);
      if (row?.deleted_at && row.deleted_at !== '0') continue;
      const cost = source === 'workbuddy' && st.size > MAX_FILE ? WORKBUDDY_TAIL + 1 : st.size;
      if (scanned + cost > MAX_SOURCE_BYTES) { partial = true; continue; }
      scanned += cost;
      const ref = { root, file, group: rel.length >= 2 ? rel[0] : '' };
      let parsed;
      try { parsed = await parseFile(source, ref); } catch { partial = true; continue; }
      if (!(row ? parsed.messages.length : parsed.messages.some(m => m.role === 'user'))) { partial = true; continue; }
      const nativeId = (row ? stem : parsed.nativeId) || (source === 'antigravity' ? rel[0] : stem);
      if (row) {
        parsed.title = collapse(row.custom_title) || collapse(row.title) || parsed.title;
        parsed.cwd = displayPath(row.cwd) || parsed.cwd;
        parsed.updatedAt = Math.max(parsed.updatedAt, ...[row.last_activity_at, row.updated_at].map(v => Number(v) || stamp(v) || 0));
      }
      if (agMetadata) {
        const summary = agMetadata.get(root).metadata.get(nativeId);
        if (summary) {
          summarized++;
          parsed.title = collapse(summary.title) || parsed.title;
          parsed.cwd = antigravityWorkspace(summary.workspace_uris) || parsed.cwd;
          const modified = stamp(summary.last_modified_time);
          if (Number.isFinite(modified)) parsed.updatedAt = modified;
        }
        partial ||= parsed.truncated;
      }
      if (seen.has(nativeId)) continue;
      seen.add(nativeId);
      const summary = publicSummary(source, nativeId, parsed, ref);
      if (source === 'workbuddy') {
        ref.snapshotBytes = parsed.fileBytes;
        summary._revision = workbuddyRevision(summary.title, parsed.messages);
      }
      tasks.push(summary);
      count++;
    }
    if (agMetadata) partial ||= summarized < [...agMetadata.values()].reduce((total, entry) => total + entry.count, 0);
    sources.push(sourceState(source, name, count, found, partial));
  }
  await scanOpenCode(sources, tasks, home, env);
  tasks.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  return { sources, tasks };
}

export async function readHistory(task) {
  const ref = task._ref;
  if (ref.kind === 'sqlite') {
    const db = await openDb(ref);
    try { const { messages, truncated } = openCodeTranscript(db, ref); return { messages, truncated }; }
    finally { db.close(); }
  }
  const { messages, truncated } = await parseFile(task.source, ref);
  if (task._revision && workbuddyRevision(task.title, messages) !== task._revision) throw new Error('WorkBuddy transcript changed; scan again');
  return { messages, truncated };
}
