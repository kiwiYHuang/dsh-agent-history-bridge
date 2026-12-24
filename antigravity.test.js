import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { scanHistory, readHistory } from './scanner.js';

const baseDir = (home, variant = 'antigravity') => join(home, '.gemini', variant);
async function fixture(t) {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'dsh-antigravity-')));
  t.after(() => rm(home, { recursive: true, force: true }));
  return home;
}
async function transcript(root, id, fields = {}, filename = 'transcript_full.jsonl') {
  const path = join(root, 'brain', id, '.system_generated', 'logs', filename);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({ type: 'USER_INPUT', content: `Synthetic prompt ${id}`, ...fields }));
}
async function summaries(root, rows) {
  await mkdir(root, { recursive: true });
  const db = new DatabaseSync(join(root, 'conversation_summaries.db'));
  try {
    db.exec('CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY, title TEXT, workspace_uris TEXT, last_modified_time TEXT, preview TEXT, raw_summary BLOB)');
    const insert = db.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)');
    for (const row of rows) insert.run(...row, 'not a transcript', Buffer.from('not a transcript'));
  } finally { db.close(); }
}

test('Antigravity joins readable tasks to native summary metadata in the same profile', async t => {
  const home = await fixture(t);
  const root = baseDir(home);
  await transcript(root, 'plain');
  await transcript(root, 'encoded');
  await transcript(root, 'encoded', { content: 'Short fallback' }, 'transcript.jsonl');
  await transcript(root, 'empty');
  await transcript(baseDir(home, 'antigravity-cli'), 'other-profile', { cwd: home });
  const modified = '2026-01-02T03:04:05.000Z';
  await summaries(root, [
    ['plain', 'Native plain', '["file:///synthetic/Example%20Workspace"]', modified],
    ['encoded', 'Native encoded', '["file:///c%3A/synthetic/Encoded%20Workspace"]', modified],
    ['empty', 'Native workspace-free', '', modified],
    ['other-profile', 'Wrong profile', '["file:///synthetic/Wrong"]', modified],
  ]);
  const { sources, tasks } = await scanHistory({ home, env: {} });
  assert.equal(tasks.filter(t => t.cwd).length, 3);
  const rows = new Map(tasks.map(row => [row.title, row]));
  assert.equal(rows.get('Native plain').cwd, '/synthetic/Example Workspace');
  assert.equal(rows.get('Native plain').group, 'Example Workspace');
  assert.equal(rows.get('Native encoded').cwd, win32.join('c:\\', 'synthetic', 'Encoded Workspace'));
  assert.equal(rows.get('Native encoded').group, 'Encoded Workspace');
  assert.equal(rows.get('Native encoded').updatedAt, Date.parse(modified));
  assert.equal(rows.get('Native workspace-free').cwd, '');
  assert.equal(rows.get('Native workspace-free').group, '');
  assert.equal(rows.get('Synthetic prompt other-profile').cwd, home);
  assert.deepEqual(sources.find(s => s.id === 'antigravity'), { id: 'antigravity', name: 'Antigravity', count: 4, status: 'partial' });
  assert.deepEqual(await readHistory(rows.get('Native encoded')), { messages: [{ role: 'user', text: 'Synthetic prompt encoded' }], truncated: false });
});

test('Antigravity ignores invalid or remote workspace URIs and never imports summaries as messages', async t => {
  const home = await fixture(t);
  const root = baseDir(home);
  await transcript(root, 'readable', { workspace_path: home });
  await summaries(root, [
    ['readable', 'Readable', '["https://example.invalid/a","file://example.invalid/a","file:///synthetic/%00bad","file:///synthetic/%2fbad","file:///synthetic/%5cbad"]', null],
    ['opaque', 'Opaque only', '["file:///synthetic/Opaque"]', null],
  ]);
  const { sources, tasks } = await scanHistory({ home, env: {} });
  assert.equal(sources.find(s => s.id === 'antigravity').status, 'partial');
  assert.deepEqual(tasks.map(t => [t.title, t.cwd]), [['Readable', home]]);
  assert.deepEqual((await readHistory(tasks[0])).messages, [{ role: 'user', text: 'Synthetic prompt readable' }]);
});

test('Antigravity reports metadata-only history as unsupported', async t => {
  const home = await fixture(t);
  await summaries(baseDir(home), [['opaque', 'Opaque only', '', null]]);
  const { sources, tasks } = await scanHistory({ home, env: {} });
  assert.deepEqual(sources.find(s => s.id === 'antigravity'), { id: 'antigravity', name: 'Antigravity', count: 0, status: 'unsupported' });
  assert.deepEqual(tasks, []);
});
