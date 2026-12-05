import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// All production SQLite connections are explicitly read-only. Only this audit
// directory receives output. No application modules with startup writes load.
const root = 'D:/ZhixuData/data';
const db = new DatabaseSync(path.join(root, 'zhixu.db'), { readOnly: true });
const all = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);
const output = { capturedAt: new Date().toISOString(), database: path.join(root, 'zhixu.db') };
output.integrity = all('PRAGMA integrity_check');
output.foreignKeyViolations = all('PRAGMA foreign_key_check');
output.pragmas = Object.fromEntries(['journal_mode','page_size','page_count','freelist_count'].map(name => [name, one(`PRAGMA ${name}`)]));
output.counts = Object.fromEntries(['documents','articles','papers','folders','reading_states','reading_annotations','reading_sessions','github_projects','import_jobs','knowledge_cards','document_pages'].map(table => [table, one(`SELECT count(*) AS n FROM ${table}`).n]));
output.documentStatuses = all('SELECT extraction_status,ocr_status,count(*) AS n FROM documents GROUP BY extraction_status,ocr_status');
output.articleStatuses = all('SELECT translation_status,count(*) AS n FROM articles GROUP BY translation_status');
output.paperStatuses = all('SELECT full_translation_status,full_translation_fidelity,count(*) AS n FROM papers GROUP BY full_translation_status,full_translation_fidelity');
output.importStatuses = all('SELECT job_type,status,count(*) AS n FROM import_jobs GROUP BY job_type,status');
output.failedJobs = all("SELECT id,job_type,target_type,target_id,error_message,updated_at FROM import_jobs WHERE status='failed' ORDER BY updated_at DESC LIMIT 20");
output.ocrFailures = all("SELECT id,original_name,extension,ocr_status,ocr_error,length(extracted_text) AS textChars FROM documents WHERE ocr_status='failed'");
output.emptyDocuments = all("SELECT id,original_name,extension,extraction_status,ocr_status FROM documents WHERE length(trim(extracted_text))=0");
output.emptyPapers = all("SELECT id,title,pdf_url,source_type,full_translation_status,extraction_error FROM papers WHERE length(trim(source_text))=0");
output.paperErrors = all("SELECT id,title,extraction_error,full_translation_error FROM papers WHERE coalesce(extraction_error,'')<>'' OR coalesce(full_translation_error,'')<>''");
output.paperFidelity = all("SELECT id,title,full_translation_status,full_translation_fidelity,full_translation_fidelity_message FROM papers WHERE full_translation_status='ready' AND full_translation_fidelity<>'complete'");
output.fts = {
  documentCount: one('SELECT count(*) AS n FROM document_search').n,
  articleCount: one('SELECT count(*) AS n FROM article_search').n,
  missingDocuments: one('SELECT count(*) AS n FROM documents d WHERE NOT EXISTS(SELECT 1 FROM document_search s WHERE s.document_id=d.id)').n,
  missingArticles: one('SELECT count(*) AS n FROM articles a WHERE NOT EXISTS(SELECT 1 FROM article_search s WHERE s.article_id=a.id)').n,
  duplicateDocuments: all('SELECT document_id,count(*) AS n FROM document_search GROUP BY document_id HAVING count(*)>1'),
  duplicateArticles: all('SELECT article_id,count(*) AS n FROM article_search GROUP BY article_id HAVING count(*)>1'),
};
output.dangling = {};
for (const table of ['content_folders','content_tags','favorites','reading_states','reading_annotations','reading_sessions','topic_items','knowledge_cards']) {
  output.dangling[table] = all(`SELECT target_type,count(*) AS n FROM ${table} r WHERE (target_type='document' AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=r.target_id)) OR (target_type='article' AND NOT EXISTS(SELECT 1 FROM articles a WHERE a.id=r.target_id)) OR (target_type='paper' AND NOT EXISTS(SELECT 1 FROM papers p WHERE p.id=r.target_id)) GROUP BY target_type`);
}
output.unfiled = {
 documents: one("SELECT count(*) AS n FROM documents d WHERE NOT EXISTS(SELECT 1 FROM content_folders f WHERE f.target_type='document' AND f.target_id=d.id)").n,
 articles: one("SELECT count(*) AS n FROM articles a WHERE NOT EXISTS(SELECT 1 FROM content_folders f WHERE f.target_type='article' AND f.target_id=a.id)").n
};
const docs = all('SELECT id,stored_name,size_bytes,sha256 FROM documents');
const diskFiles = fs.readdirSync(path.join(root,'attachments'),{withFileTypes:true}).filter(x=>x.isFile()).map(x=>x.name);
output.attachments = { records: docs.length, diskFiles: diskFiles.length, missing: [], sizeMismatch: [], hashMismatch: [], hashed: 0, unreferenced: diskFiles.filter(name=>!docs.some(d=>d.stored_name===name)) };
for (const doc of docs) {
  const file = path.join(root,'attachments',doc.stored_name);
  if (!fs.existsSync(file)) { output.attachments.missing.push(doc.id); continue; }
  if (fs.statSync(file).size !== doc.size_bytes) output.attachments.sizeMismatch.push(doc.id);
  const hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  output.attachments.hashed++;
  if(hash!==doc.sha256) output.attachments.hashMismatch.push(doc.id);
}
const backupFiles = fs.readdirSync(path.join(root,'backups')).filter(f=>/^zhixu-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
const latestBackup = backupFiles.at(-1);
if (latestBackup) {
 const backupPath=path.join(root,'backups',latestBackup);
 const backup=new DatabaseSync(backupPath,{readOnly:true});
 output.latestBackup={name:latestBackup,modifiedAt:fs.statSync(backupPath).mtime.toISOString(),integrity:backup.prepare('PRAGMA integrity_check').all(),counts:Object.fromEntries(['documents','articles','papers'].map(t=>[t,backup.prepare(`SELECT count(*) AS n FROM ${t}`).get().n]))};
 backup.close();
}
output.textSizes = {
 documents:one('SELECT sum(length(extracted_text)) AS totalChars,max(length(extracted_text)) AS maximumChars FROM documents'),
 articles:one('SELECT sum(length(content_html)+length(content_text)+length(translated_html)+length(translated_text)) AS totalChars,max(length(content_html)+length(content_text)+length(translated_html)+length(translated_text)) AS maximumChars FROM articles'),
 papers:one('SELECT sum(length(source_text)+length(source_html)+length(full_translation_html)) AS totalChars FROM papers')
};
db.close();
fs.writeFileSync(new URL('./database-evidence.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify(output,null,2));
