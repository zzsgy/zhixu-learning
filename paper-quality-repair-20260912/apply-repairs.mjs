import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {DatabaseSync} from 'node:sqlite';import {createRequire} from 'node:module';import assert from 'node:assert/strict';import crypto from 'node:crypto';
const out=path.dirname(fileURLToPath(import.meta.url));const source='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';const require=createRequire(source+'/package.json');const {parseHTML}=require('linkedom');
const {analyzePaperHtmlStructure,validatePaperTranslationStructure}=await import(pathToFileURL(source+'/lib/paper-structure.mjs'));
const {createDatabaseSnapshot}=await import(pathToFileURL(source+'/lib/backup-service.mjs'));
const ids={react:'paper_41a5fd37-f45e-406e-ae28-48e89111c1f9',mamba:'candidate_22b41b7a-d847-409d-be2a-544598fc63a2',scaling:'candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee',hnsw:'paper_817b64cb-a97d-4898-87ea-25002bda09de'};
const titles={mamba:'Mamba：基于选择性状态空间的线性时间序列建模',scaling:'迈向智能体系统扩展的科学'};
const requests=process.argv.slice(2);assert(requests.length);const db=new DatabaseSync('D:/ZhixuData/data/zhixu.db');db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
const receipt={createdAt:new Date().toISOString(),snapshot:createDatabaseSnapshot(db,{dataDirectory:'D:/ZhixuData/data',backupDirectory:'D:/ZhixuData/data/backups',kind:'manual'}),results:[]};
const jobs=[];
for(const key of requests){assert(ids[key]);const id=ids[key];const p=db.prepare('SELECT * FROM papers WHERE id=?').get(id);const baseline=JSON.parse(fs.readFileSync(path.join(out,id,'record.json'),'utf8'));
 assert.equal(p.full_translation_html,baseline.full_translation_html,`${key}: concurrent translation change`);
 const html=fs.readFileSync(path.join(out,key+'-repaired-source.html'),'utf8');const zh=fs.readFileSync(path.join(out,key+'-repaired-translation.html'),'utf8');
 const evidence=JSON.parse(fs.readFileSync(path.join(out,key+'-repair-evidence.json'),'utf8'));
 assert(!/work.in.progress/i.test(evidence.status||''),'Unfinished work');assert(html.length>5000&&zh.length>5000);
 const root=parseHTML('<main>'+html+'</main>').document.querySelector('main'),transRoot=parseHTML('<main>'+zh+'</main>').document.querySelector('main');
 assert.equal(transRoot.querySelectorAll('script,iframe,object,embed,math').length,0,'Unsupported or unsafe translation elements');
 const stats=analyzePaperHtmlStructure(html);const sourceStructure={...stats,sourceKind:key==='hnsw'?'pdf_verified':'arxiv_html',contentScope:'fulltext',structureFidelity:'complete',structureMessage:key==='hnsw'?'已对照原 PDF 全部 13 页核验正文、15 图、5 算法、3 表和编号公式；原图已本地保存。':'已按公开论文完整原文逐项核对图、表、公式和附录。',repairEvidence:evidence};
 if(key==='mamba')sourceStructure.structureMessage+=' 原出版源图 17 图注自身残缺，已原样保留并注明。';
 const result=validatePaperTranslationStructure(sourceStructure,zh);assert.equal(result.fidelity,'complete',`${key}: ${result.message}`);
 for(const img of transRoot.querySelectorAll('img')){
  const url=img.getAttribute('src');assert(/^https:\/\//.test(url)||/^\/api\/papers\/[a-zA-Z0-9_-]+\/assets\/[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(url));
  if(url.startsWith('/api/')){const filename=path.basename(url);const asset=path.join('D:/ZhixuData/data/papers/assets',id,filename);assert(fs.existsSync(asset),'Missing local image '+filename);}
  else {const hash=crypto.createHash('sha256').update(url).digest('hex');assert(['.png','.svg','.jpg','.jpeg','.webp','.avif','.gif'].some(ext=>fs.existsSync('D:/ZhixuData/data/article-images/'+hash+ext)),'Uncached remote asset '+url);}
 }
 const sourceText=root.textContent;const wordCount=sourceText.split(/\s+/).filter(Boolean).length;
 jobs.push({id,key,html,zh,sourceText,wordCount,sourceStructure,result});
 receipt.results.push({id,key,title:p.title,beforeFidelity:p.full_translation_fidelity,sourceStructure:stats,validation:result,sourceSha256:crypto.createHash('sha256').update(html).digest('hex'),translationSha256:crypto.createHash('sha256').update(zh).digest('hex')});
}
db.exec('BEGIN IMMEDIATE');try{
 for(const j of jobs){assert.equal(db.prepare('SELECT full_translation_html FROM papers WHERE id=?').get(j.id).full_translation_html,JSON.parse(fs.readFileSync(path.join(out,j.id,'record.json'),'utf8')).full_translation_html,'Concurrent update');
 db.prepare(`UPDATE papers SET source_text=?,source_html=?,source_structure_json=?,source_text_word_count=?,full_translation_html=?,full_translation_status='ready',full_translation_source='codex',full_translated_at=?,full_translation_error=NULL,full_translation_structure_json=?,full_translation_fidelity=?,full_translation_fidelity_message=?,extraction_error=NULL,title_zh=COALESCE(NULLIF(title_zh,''),?),updated_at=? WHERE id=?`).run(j.sourceText,j.html,JSON.stringify(j.sourceStructure),j.wordCount,j.zh,receipt.createdAt,JSON.stringify(j.result.translation),j.result.fidelity,j.key==='mamba'?j.result.message+' 原版图 17 图注残缺已明确注明。':j.result.message,titles[j.key]||null,receipt.createdAt,j.id);
 }
 assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);db.exec('COMMIT');
}catch(e){db.exec('ROLLBACK');throw e;}finally{db.close();}
fs.writeFileSync(path.join(out,'applied-'+requests.join('-')+'.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt,null,2));
