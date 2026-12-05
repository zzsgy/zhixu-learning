import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const production = 'C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const { parseHTML } = createRequire(production + '/package.json')('linkedom');
const { createFullBackup, verifyFullBackup } = await import(pathToFileURL(production + '/lib/backup-service.mjs'));
const db = new DatabaseSync('D:/ZhixuData/data/zhixu.db', { readOnly: true });
let backup;
try { backup = await createFullBackup(db, { dataDirectory: 'D:/ZhixuData/data' }); }
finally { db.close(); }
console.log(JSON.stringify({ phase: 'created', ...backup }));
const verification = await verifyFullBackup(backup.path);
const files = new Set(JSON.parse(fs.readFileSync(path.join(backup.path, 'manifest.json'), 'utf8')).files.map(f => f.path));
const snapshot = new DatabaseSync(path.join(backup.path, 'zhixu.db'), { readOnly: true });
const repairedIds = new Set(['paper_41a5fd37-f45e-406e-ae28-48e89111c1f9','candidate_22b41b7a-d847-409d-be2a-544598fc63a2','candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee','paper_817b64cb-a97d-4898-87ea-25002bda09de','paper_e261eef3-82e3-4fab-8b57-c8f2221dd107']);
const references = [];
try {
  const papers = snapshot.prepare('SELECT id,full_translation_status,full_translation_fidelity,full_translation_html FROM papers').all();
  assert.equal(papers.length, 17);
  for (const paper of papers) {
    assert.equal(paper.full_translation_status, 'ready');
    assert.equal(paper.full_translation_fidelity, 'complete');
    if (!repairedIds.has(paper.id)) continue;
    const { document } = parseHTML('<main>' + paper.full_translation_html + '</main>');
    for (const image of document.querySelectorAll('main img')) {
      const url = image.getAttribute('src');
      let asset;
      if (url.startsWith('/api/papers/')) {
        const match = url.match(/^\/api\/papers\/([a-zA-Z0-9_-]+)\/assets\/([a-zA-Z0-9_-]+\.(?:png|jpe?g|webp))$/);
        assert(match);
        asset = `papers/assets/${match[1]}/${match[2]}`;
      } else {
        assert(url.startsWith('https://'));
        const hash = crypto.createHash('sha256').update(url).digest('hex');
        asset = [...files].find(f => f.startsWith('article-images/' + hash + '.'));
      }
      assert(asset && files.has(asset), 'Backup missing repaired-paper image: ' + url);
      references.push({ paperId: paper.id, url, backupAsset: asset });
    }
    assert(files.has(`papers/${paper.id}.pdf`), 'Missing original PDF: ' + paper.id);
  }
} finally { snapshot.close(); }
const receipt = { createdAt: new Date().toISOString(), backup, verification, repairedPaperImageReferences: references.length, references, paperCount: 17, paperReadyComplete: 17 };
fs.writeFileSync(path.join(import.meta.dirname, 'final-backup-receipt.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify({ backup, verification, repairedPaperImageReferences: references.length, paperCount: 17, paperReadyComplete: 17 }, null, 2));
