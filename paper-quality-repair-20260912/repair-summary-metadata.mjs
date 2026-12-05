import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const production = 'C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const { parseHTML } = createRequire(production + '/package.json')('linkedom');
const { createDatabaseSnapshot } = await import(pathToFileURL(production + '/lib/backup-service.mjs'));
const db = new DatabaseSync('D:/ZhixuData/data/zhixu.db');
db.exec('PRAGMA busy_timeout=5000');
const jobs = [
  ['mamba', 'candidate_22b41b7a-d847-409d-be2a-544598fc63a2', '如今支撑'],
  ['scaling', 'candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee', '智能体是基于语言模型'],
].map(([key, id, prefix]) => {
  const paper = db.prepare('SELECT id,title_zh,abstract_zh,full_translation_html FROM papers WHERE id=?').get(id);
  assert(paper);
  assert(!String(paper.abstract_zh || '').trim(), 'Existing Chinese abstract must not be overwritten');
  const html = fs.readFileSync(path.join(import.meta.dirname, key + '-repaired-translation.html'), 'utf8');
  assert.equal(html, paper.full_translation_html, 'Unexpected content change');
  const { document } = parseHTML('<main>' + html + '</main>');
  const matches = [...document.querySelectorAll('main > p')].filter(p => p.textContent.startsWith(prefix));
  assert.equal(matches.length, 1);
  const abstractZh = matches[0].textContent;
  assert(abstractZh.length > 400 && abstractZh.length < 2000);
  return { id, key, abstractZh, oldAbstractZh: paper.abstract_zh };
});
const snapshot = createDatabaseSnapshot(db, { dataDirectory: 'D:/ZhixuData/data', kind: 'manual' });
db.exec('BEGIN IMMEDIATE');
try {
  for (const job of jobs) {
    const result = db.prepare("UPDATE papers SET abstract_zh=?,translation_source='codex',translated_at=?,updated_at=? WHERE id=? AND COALESCE(abstract_zh,'')=''").run(job.abstractZh, new Date().toISOString(), new Date().toISOString(), job.id);
    assert.equal(result.changes, 1);
  }
  db.exec('COMMIT');
} catch (error) { db.exec('ROLLBACK'); throw error; }
finally { db.close(); }
const result = { createdAt: new Date().toISOString(), snapshot, note: 'Copied the already verified full translated abstract verbatim; no new summary or third-party translation.', jobs };
fs.writeFileSync(path.join(import.meta.dirname, 'summary-metadata-receipt.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ snapshot, updated: jobs.map(j => ({ id: j.id, abstractCharacters: j.abstractZh.length })) }, null, 2));
