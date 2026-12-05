import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {DatabaseSync} from 'node:sqlite';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const out=path.dirname(fileURLToPath(import.meta.url));const data='D:/ZhixuData/data';
const pairs=[
 ['paper_cfe9f0bf-e5fc-4f74-9399-ce8b0cae4f86','paper_8e68cd62-98c2-42dc-8d1e-064eccb81981'],
 ['paper_e261eef3-82e3-4fab-8b57-c8f2221dd107','paper_2c1f8519-6c09-41bf-b0da-f51a465306ca'],
 ['paper_6da35d5c-8a45-4862-b946-59e4a26c6c64','candidate_216c3edd-302a-43bc-a838-e0a25f9fd966'],
 ['paper_8e6b2283-6380-4c0a-ab95-661545b90786','candidate_3fc0ffbf-188d-42dc-abfa-90e30a3d5a1e'],
 ['paper_41a5fd37-f45e-406e-ae28-48e89111c1f9','candidate_4c1b890a-6cc5-4b4e-8181-9f47e55810a7'],
];
const db=new DatabaseSync(data+'/zhixu.db');db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
const {createDatabaseSnapshot}=await import(pathToFileURL('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/lib/backup-service.mjs'));
const snapshot=createDatabaseSnapshot(db,{dataDirectory:data,backupDirectory:data+'/backups',kind:'manual'});
const tableNames=db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE '%search%'").all().map(r=>r.name);
const counts=()=>Object.fromEntries(['papers','documents','articles','reading_sessions','reading_annotations','knowledge_cards','ai_conversations','ai_messages'].map(t=>[t,db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]));
const before=counts();const secondsBefore=db.prepare('SELECT SUM(active_seconds) n FROM reading_sessions').get().n;
const archive={snapshot,before,pairs:[],copiedPdfs:[]};
const jsonFields=[['ai_conversations','source_refs_json'],['ai_messages','citations_json'],['import_jobs','payload_json'],['import_jobs','result_json']];
const replaceDeep=(v,from,to)=>typeof v==='string'?v.replaceAll(from,to):Array.isArray(v)?v.map(x=>replaceDeep(x,from,to)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,replaceDeep(x,from,to)])):v;
db.exec('BEGIN IMMEDIATE');
try{
 for(const [keep,remove] of pairs){
  const a=db.prepare('SELECT * FROM papers WHERE id=?').get(keep), b=db.prepare('SELECT * FROM papers WHERE id=?').get(remove);assert(a&&b,'Missing pair');
  const sha=id=>{const p=path.join(data,'papers',id+'.pdf');return fs.existsSync(p)?crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'):null;};
  assert((a.identity_key&&a.identity_key===b.identity_key)||(sha(keep)&&sha(keep)===sha(remove)),'Identity mismatch');
  const relations={};for(const t of tableNames){const cols=db.prepare(`PRAGMA table_info("${t}")`).all().map(c=>c.name);for(const c of ['target_id','primary_target_id','selected_paper_id'])if(cols.includes(c)){const rows=db.prepare(`SELECT * FROM "${t}" WHERE "${c}" IN (?,?)`).all(keep,remove);if(rows.length)relations[t]=rows;}}
  // Existing annotations need anchor remapping if translations differ: refuse rather than silently corrupt them.
  if(a.full_translation_html!==b.full_translation_html)assert(!(relations.reading_annotations||[]).some(r=>r.target_id===remove)&&!(relations.knowledge_cards||[]).some(r=>r.target_id===remove),'Requires anchor remapping');
  archive.pairs.push({keep:a,removed:b,relations});
  const sa=db.prepare("SELECT * FROM reading_states WHERE target_type='paper' AND target_id=?").get(keep),sb=db.prepare("SELECT * FROM reading_states WHERE target_type='paper' AND target_id=?").get(remove);
  if(sb){const rank={unread:0,reading:1,completed:2};const state=rank[sa?.reading_status||'unread']>=rank[sb.reading_status]?sa:sb;const notes=[...new Set([sa?.note_text,sb.note_text].filter(Boolean))].join('\n\n--- 合并的重复论文笔记 ---\n\n');
   db.prepare(`INSERT INTO reading_states(target_type,target_id,reading_status,progress_percent,note_text,updated_at) VALUES('paper',?,?,?,?,?) ON CONFLICT(target_type,target_id) DO UPDATE SET reading_status=excluded.reading_status,progress_percent=excluded.progress_percent,note_text=excluded.note_text,updated_at=excluded.updated_at`).run(keep,state?.reading_status||'unread',Math.max(sa?.progress_percent||0,sb.progress_percent),notes,[sa?.updated_at,sb.updated_at].filter(Boolean).sort().at(-1));
   db.prepare("DELETE FROM reading_states WHERE target_type='paper' AND target_id=?").run(remove);
  }
  for(const t of ['reading_sessions','reading_annotations','knowledge_cards','import_jobs'])db.prepare(`UPDATE ${t} SET target_id=? WHERE target_type='paper' AND target_id=?`).run(keep,remove);
  for(const t of ['favorites','content_tags','topic_items','content_folders']){
   const cols=db.prepare(`PRAGMA table_info(${t})`).all().map(c=>c.name);const rows=db.prepare(`SELECT * FROM ${t} WHERE target_type='paper' AND target_id=?`).all(remove);
   for(const r of rows){if(t==='content_folders'){const other=db.prepare("SELECT folder_id FROM content_folders WHERE target_type='paper' AND target_id=?").get(keep);assert(!other||other.folder_id===r.folder_id,'Conflicting folder; preserve both before merging');}r.target_id=keep;db.prepare(`INSERT OR IGNORE INTO ${t}(${cols.join(',')}) VALUES(${cols.map(()=>'?').join(',')})`).run(...cols.map(c=>r[c]));}
   db.prepare(`DELETE FROM ${t} WHERE target_type='paper' AND target_id=?`).run(remove);
  }
  db.prepare("UPDATE ai_conversations SET primary_target_id=? WHERE primary_target_type='paper' AND primary_target_id=?").run(keep,remove);
  db.prepare('UPDATE paper_week_status SET selected_paper_id=? WHERE selected_paper_id=?').run(keep,remove);
  for(const [t,c] of jsonFields)for(const r of db.prepare(`SELECT id,${c} value FROM ${t} WHERE ${c} LIKE ?`).all('%'+remove+'%'))db.prepare(`UPDATE ${t} SET ${c}=? WHERE id=?`).run(JSON.stringify(replaceDeep(JSON.parse(r.value),remove,keep)),r.id);
  const sourcePdf=path.join(data,'papers',remove+'.pdf'),targetPdf=path.join(data,'papers',keep+'.pdf');
  if(!fs.existsSync(targetPdf)&&fs.existsSync(sourcePdf)){fs.copyFileSync(sourcePdf,targetPdf,fs.constants.COPYFILE_EXCL);archive.copiedPdfs.push({from:sourcePdf,to:targetPdf});}
  db.prepare('DELETE FROM papers WHERE id=?').run(remove);
 }
 const after=counts();assert.equal(after.papers,before.papers-pairs.length);for(const [t,n] of Object.entries(before))if(t!=='papers')assert.equal(after[t],n,t);assert.equal(db.prepare('SELECT SUM(active_seconds) n FROM reading_sessions').get().n,secondsBefore);
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
 fs.writeFileSync(path.join(out,'deduplication-archive.json'),JSON.stringify(archive,null,2));
 db.exec('COMMIT');fs.writeFileSync(path.join(out,'deduplication-receipt.json'),JSON.stringify({snapshot,before,after,pairs,secondsBefore,secondsAfter:secondsBefore},null,2));console.log(JSON.stringify({snapshot,before,after,preservedReadingSeconds:secondsBefore},null,2));
}catch(e){db.exec('ROLLBACK');throw e;}finally{db.close();}
