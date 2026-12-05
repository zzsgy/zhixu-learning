import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const dataDirectory = 'D:/ZhixuData/data';
const before = JSON.parse(fs.readFileSync(new URL('./backup-before-deploy.json', import.meta.url), 'utf8'));
const current = new DatabaseSync(path.join(dataDirectory, 'zhixu.db'), { readOnly: true });
const snapshot = new DatabaseSync(path.join(before.backup.path, 'zhixu.db'), { readOnly: true });
const summary = {};
try {
  summary.integrity = current.prepare('PRAGMA integrity_check').get().integrity_check;
  assert.equal(summary.integrity, 'ok');
  assert.equal(current.prepare('PRAGMA foreign_key_check').all().length, 0);
  summary.counts = Object.fromEntries(Object.entries(before.before).map(([table, count]) => {
    const actual = current.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    assert.equal(actual, count, table);
    return [table, actual];
  }));
  summary.unchangedContentTables = [];
  for (const table of ['documents','articles','papers','reading_states','reading_annotations','folders','content_folders','favorites','content_tags']) {
    const columns = snapshot.prepare(`PRAGMA table_info(${table})`).all().map(row => row.name);
    const sql = `SELECT ${columns.map(name => `"${name}"`).join(',')} FROM ${table} ORDER BY rowid`;
    assert.deepEqual(current.prepare(sql).all(), snapshot.prepare(sql).all(), `内容/关系变化: ${table}`);
    summary.unchangedContentTables.push(table);
  }
  let verifiedAttachments = 0;
  for (const row of current.prepare('SELECT stored_name,size_bytes,sha256 FROM documents').all()) {
    const bytes = fs.readFileSync(path.join(dataDirectory,'attachments',row.stored_name));
    assert.equal(bytes.length,row.size_bytes);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),row.sha256);
    verifiedAttachments++;
  }
  summary.verifiedAttachments = verifiedAttachments;
  assert.equal(current.prepare('SELECT COALESCE(SUM(active_seconds),0) AS n FROM reading_session_days').get().n,current.prepare('SELECT COALESCE(SUM(active_seconds),0) AS n FROM reading_sessions').get().n);
} finally { current.close(); snapshot.close(); }
const base = 'http://127.0.0.1:47821';
async function get(route) { const response = await fetch(base+route); assert.ok(response.ok,route); return response.json(); }
summary.listPages = {};
for (const type of ['documents','articles']) {
  const pages = []; const ids = new Set(); let offset = 0;
  while (true) {
    const page = await get(`/api/${type}?limit=200&offset=${offset}`); pages.push(page[type].length);
    for (const item of page[type]) { ids.add(item.id); assert.ok(!('contentText' in item) && !('extractedText' in item) && !('translatedHtml' in item)); }
    if (!page.hasMore) { assert.equal(ids.size,page.total); break; }
    offset += page[type].length;
  }
  summary.listPages[type] = pages;
}
summary.searchPages = [];
const ids = new Set(); let offset = 0;
while (true) {
  const page = await get(`/api/search?q=${encodeURIComponent('数据')}&limit=200&offset=${offset}`);
  summary.searchPages.push(page.results.length);
  for (const item of page.results) { assert.equal(item.id,item.targetId); ids.add(item.targetType+':'+item.targetId); }
  if (!page.hasMore) { assert.equal(ids.size,page.total); summary.searchTotal=page.total; break; }
  offset += page.results.length;
}
const papers = await get('/api/papers');
summary.duplicateGroupsPreserved = papers.duplicates.length;
const response = await fetch(base+'/api/papers/import/url',{ method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://arxiv.org/abs/2512.08296'}) });
const duplicate = await response.json(); assert.equal(response.status,200,JSON.stringify(duplicate)); assert.equal(duplicate.duplicate,true); assert.equal(duplicate.importJob,null);
summary.originalReportedPaperDuplicate = { reused:true, paperId:duplicate.paper.id, status:duplicate.paper.fullTranslationStatus };
assert.equal((await get('/api/papers')).papers.length,papers.papers.length);
summary.pendingCleanup = (await get('/api/storage/cleanup')).pendingFileCount;
summary.verifiedAt = new Date().toISOString();
fs.writeFileSync(new URL('./deployment-verification.json',import.meta.url),JSON.stringify(summary,null,2));
console.log(JSON.stringify(summary,null,2));
