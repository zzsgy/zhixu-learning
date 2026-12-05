import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
const source='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const output=import.meta.dirname,mode=process.argv[2];
assert(['before','after'].includes(mode));
const {createDatabaseSnapshot}=await import(pathToFileURL(source+'/lib/backup-service.mjs'));
const db=new DatabaseSync('D:/ZhixuData/data/zhixu.db',{readOnly:true});
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const tables=['papers','documents','articles','folders','content_folders','reading_annotations','content_tags','favorites'];
const inventory={};
for(const table of tables){
  const exists=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table);
  if(!exists)continue;
  const rows=db.prepare(`SELECT * FROM ${table}`).all().map(row=>JSON.stringify(row)).sort();
  inventory[table]={count:rows.length,sha256:hash(JSON.stringify(rows))};
}
assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
const snapshot=createDatabaseSnapshot(db,{dataDirectory:'D:/ZhixuData/data',kind:'manual'});
if(mode==='before'){
  assert(!fs.existsSync(path.join(output,'before.json')),'Do not overwrite recovery baseline');
  for(const file of ['lib/database.mjs','server.mjs','public/app.js','public/index.html','PROJECT_STATUS.md']){
    const target=path.join(output,'source-before',file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(source,file),target,fs.constants.COPYFILE_EXCL);
  }
}else{
  const baseline=JSON.parse(fs.readFileSync(path.join(output,'before.json'),'utf8'));
  for(const [table,value] of Object.entries(baseline.inventory))assert.deepEqual(inventory[table],value,`${table} changed during deployment`);
  const old=new DatabaseSync(baseline.snapshot,{readOnly:true});
  try {
    for(const table of ['reading_states','reading_sessions']) {
      const sql=`SELECT * FROM ${table} WHERE target_type='paper'`;
      const previous=old.prepare(sql).all().map(row=>JSON.stringify(row)).sort();
      const current=db.prepare(sql).all().map(row=>JSON.stringify(row)).sort();
      assert.deepEqual(current,previous,`${table}: paper reading records changed`);
      inventory[table+'_paper']={count:current.length,sha256:hash(JSON.stringify(current))};
    }
  } finally {old.close();}
  assert.equal(db.prepare('SELECT COUNT(*) n FROM paper_folders').get().n,0,'Do not auto-create topics in production');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM paper_folder_items').get().n,0,'Do not auto-file papers');
}
db.close();
const result={phase:mode,createdAt:new Date().toISOString(),snapshot,inventory};
fs.writeFileSync(path.join(output,mode+'.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
