// Read-only production metadata copied to disposable preview records, never IDs or content.
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
const payload = await fetch('http://127.0.0.1:47821/api/papers?page=1').then(r => r.json());
const db = new DatabaseSync(path.resolve(import.meta.dirname, '../paper-directory-upgrade-20260912/preview-data/zhixu.db'));
const update = db.prepare('UPDATE papers SET title=?,title_zh=?,abstract_zh=?,authors_json=?,published_at=? WHERE id=?');
for (let i = 0; i < payload.papers.length; i++) {
  const p = payload.papers[i];
  update.run(p.title, p.titleZh || '', p.abstractZh || p.abstract || '样式验收用摘要', JSON.stringify(p.authors), p.publishedAt || '', `preview_${i}`);
}
db.close();
console.log(`Updated ${payload.papers.length} preview metadata rows; production was read-only.`);
