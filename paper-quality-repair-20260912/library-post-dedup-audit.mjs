import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import crypto from 'node:crypto';
const base=path.dirname(fileURLToPath(import.meta.url));
const receipt=JSON.parse(fs.readFileSync(path.join(base,'deduplication-receipt.json'),'utf8'));
const inventory=JSON.parse(fs.readFileSync(path.join(base,'inventory.json'),'utf8'));
const archive=JSON.parse(fs.readFileSync(path.join(base,'deduplication-archive.json'),'utf8'));
const live=new DatabaseSync('D:/ZhixuData/data/zhixu.db',{readOnly:true});
const initial=new DatabaseSync(receipt.snapshot,{readOnly:true});
const names=live.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE '%fts%' AND name NOT LIKE '%search%'").all().map(r=>r.name);
const cols=Object.fromEntries(names.map(t=>[t,live.prepare(`PRAGMA table_info("${t}")`).all()]));
if(process.argv.includes('--schema')){console.log(names.map(t=>t+': '+cols[t].map(x=>x.name+(x.pk?'*':'')).join(',')).join('\n'));live.close();initial.close();process.exit(0);}
live.exec('BEGIN');initial.exec('BEGIN');
const map=new Map(receipt.pairs.map(([keep,remove])=>[remove,keep]));
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const all=(db,t)=>db.prepare(`SELECT * FROM "${t}"`).all();
const rows=Object.fromEntries(names.map(t=>[t,all(live,t)]));
const old=Object.fromEntries(names.filter(t=>initial.prepare("SELECT 1 FROM sqlite_schema WHERE name=? AND type='table'").get(t)).map(t=>[t,all(initial,t)]));
const issues=[];
const issue=(kind,detail)=>issues.push({kind,...detail});
const mapped=r=>{const out={...r};if(out.target_type==='paper')out.target_id=map.get(out.target_id)||out.target_id;if(out.primary_target_type==='paper')out.primary_target_id=map.get(out.primary_target_id)||out.primary_target_id;if(out.selected_paper_id)out.selected_paper_id=map.get(out.selected_paper_id)||out.selected_paper_id;return out;};
const pks=t=>cols[t].filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
const key=(r,fields)=>fields.map(f=>JSON.stringify(r[f])).join('|');
const paperIds=new Set(rows.papers.map(p=>p.id));
const expectedIds=new Set(inventory.map(p=>map.get(p.id)||p.id));
const missingPaperIds=[...expectedIds].filter(id=>!paperIds.has(id));
const unexpectedPaperIds=[...paperIds].filter(id=>!expectedIds.has(id));
if(rows.papers.length!==17||missingPaperIds.length||unexpectedPaperIds.length)issue('paper-inventory-mismatch',{actual:rows.papers.length,missingPaperIds,unexpectedPaperIds});
const removedStillPresent=[...map.keys()].filter(id=>paperIds.has(id));if(removedStillPresent.length)issue('removed-papers-remain',{ids:removedStillPresent});
const group=(items,get)=>{const m=new Map();for(const p of items){const k=get(p);if(!k)continue;const a=m.get(k)||[];a.push(p.id);m.set(k,a);}return [...m].filter(([,ids])=>ids.length>1).map(([key,ids])=>({key,ids}));};
const duplicateKeys=group(rows.papers,p=>p.identity_key);
const duplicateTitles=group(rows.papers,p=>p.title.toLowerCase().replace(/[^a-z0-9]/g,''));
const pdfHashes=rows.papers.map(p=>{const f=`D:/ZhixuData/data/papers/${p.id}.pdf`;return{id:p.id,sha256:fs.existsSync(f)?sha(fs.readFileSync(f)):null};});
const duplicatePdfHashes=group(pdfHashes,p=>p.sha256);
if(duplicateKeys.length||duplicateTitles.length||duplicatePdfHashes.length)issue('duplicate-papers',{duplicateKeys,duplicateTitles,duplicatePdfHashes});
const paperStatus=rows.papers.map(p=>{const s=JSON.parse(p.source_structure_json||'{}');return{id:p.id,title:p.title,identityKey:p.identity_key,fullTranslationStatus:p.full_translation_status,fidelity:p.full_translation_fidelity,sourceFidelity:s.structureFidelity||null,sourceKind:s.sourceKind||null,sourceCharacters:p.source_text.length,translationCharacters:p.full_translation_html.length};});
const scalingId='candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee';
for(const p of paperStatus)if(p.id!==scalingId&&(p.fullTranslationStatus!=='ready'||p.fidelity!=='complete'))issue('unexpected-incomplete-paper',p);
const orphanPaperReferences=[];
for(const t of names){
 if(t==='pending_file_deletions')continue; // A cleanup queue intentionally permits deleted targets.
 const cn=cols[t].map(c=>c.name);
 for(const r of rows[t]){
  if(cn.includes('target_id')&&r.target_type==='paper'&&r.target_id&&!paperIds.has(r.target_id))orphanPaperReferences.push({table:t,key:key(r,pks(t)),field:'target_id',paperId:r.target_id});
  if(cn.includes('primary_target_id')&&r.primary_target_type==='paper'&&r.primary_target_id&&!paperIds.has(r.primary_target_id))orphanPaperReferences.push({table:t,key:key(r,pks(t)),field:'primary_target_id',paperId:r.primary_target_id});
  if(cn.includes('selected_paper_id')&&r.selected_paper_id&&!paperIds.has(r.selected_paper_id))orphanPaperReferences.push({table:t,key:key(r,pks(t)),field:'selected_paper_id',paperId:r.selected_paper_id});
 }
}
if(orphanPaperReferences.length)issue('orphan-paper-references',{references:orphanPaperReferences});
const embeddedRemovedReferences=[];
for(const [t,c]of[['ai_conversations','source_refs_json'],['ai_messages','citations_json'],['import_jobs','payload_json'],['import_jobs','result_json']])for(const r of rows[t])for(const [removed]of map)if((r[c]||'').includes(removed))embeddedRemovedReferences.push({table:t,id:r.id,column:c,removedId:removed});
if(embeddedRemovedReferences.length)issue('stale-removed-id-json-reference',{references:embeddedRemovedReferences});
const preserve={};
const postBaselineReadingActivity=[];
// Non-mergeable records must retain their stable ID and content; only paper target IDs are remapped.
for(const t of ['reading_sessions','reading_annotations','knowledge_cards','ai_conversations','ai_messages','reading_session_days','paper_week_status']){
 const fields=pks(t);const current=new Map(rows[t].map(r=>[key(r,fields),r]));const missing=[];const changed=[];
 for(const original of old[t]||[]){const expected=mapped(original);const k=key(expected,fields);const now=current.get(k);if(!now){missing.push(k);continue;}
  const changedFields=[];
  for(const c of cols[t].map(c=>c.name)){
   if(c==='updated_at')continue;
   if(['source_refs_json','citations_json'].includes(c)){
    let expectedJson=original[c];for(const [remove,keep]of map)expectedJson=expectedJson.replaceAll(remove,keep);
    if(JSON.stringify(JSON.parse(expectedJson))!==JSON.stringify(JSON.parse(now[c])))changedFields.push(c);
   }else if(c==='active_seconds'&&now[c]>=original[c])continue;
   else if(now[c]!==expected[c])changedFields.push(c);
  }
  if(t==='reading_sessions'&&changedFields.length&&changedFields.every(c=>['last_active_at','progress_end','ended_at'].includes(c))&&now.active_seconds>=original.active_seconds&&now.last_active_at>=original.last_active_at){
   postBaselineReadingActivity.push({sessionId:original.id,targetType:now.target_type,targetId:now.target_id,before:{lastActiveAt:original.last_active_at,activeSeconds:original.active_seconds,progressEnd:original.progress_end},current:{lastActiveAt:now.last_active_at,activeSeconds:now.active_seconds,progressEnd:now.progress_end},classification:'Same preserved session, monotonic activity timestamp and accumulated duration; post-baseline reading activity, not evidence of deduplication data loss.'});
  }else if(changedFields.length)changed.push({key:k,fields:changedFields});
 }
 preserve[t]={beforeCount:(old[t]||[]).length,currentCount:rows[t].length,missing,changed};
 if(missing.length||changed.length)issue('stable-record-preservation',{table:t,missing,changed});
}
// Favorites/tags/topics are set unions; folder relation must survive with exact folder ID and sort order.
for(const t of ['favorites','content_tags','topic_items','content_folders']){
 const fields=pks(t);const current=new Map(rows[t].map(r=>[key(r,fields),r]));const missing=[];const changed=[];const expectedKeys=new Set();
 for(const r of old[t]){const expected=mapped(r);const k=key(expected,fields);expectedKeys.add(k);const now=current.get(k);if(!now)missing.push(k);else if(t==='content_folders'&&(now.folder_id!==expected.folder_id||now.sort_order!==expected.sort_order))changed.push({key:k,expectedFolderId:expected.folder_id,currentFolderId:now.folder_id,expectedSort:expected.sort_order,currentSort:now.sort_order});}
 preserve[t]={beforeCount:old[t].length,expectedUnionCount:expectedKeys.size,currentCount:rows[t].length,missing,changed};if(missing.length||changed.length)issue('relation-preservation',{table:t,missing,changed});
}
const rank={unread:0,reading:1,completed:2};
const stateCurrent=new Map(rows.reading_states.map(r=>[key(r,['target_type','target_id']),r]));
const stateMissing=[];const stateDegraded=[];const notesMissing=[];let originalNonemptyNotes=0;
for(const r of old.reading_states){const e=mapped(r);const k=key(e,['target_type','target_id']);const n=stateCurrent.get(k);if(!n){stateMissing.push(k);continue;}
 if((rank[n.reading_status]??0)<(rank[r.reading_status]??0)||n.progress_percent<r.progress_percent)stateDegraded.push({key:k,oldStatus:r.reading_status,currentStatus:n.reading_status,oldProgress:r.progress_percent,currentProgress:n.progress_percent});
 if(r.note_text){originalNonemptyNotes++;if(!n.note_text.includes(r.note_text))notesMissing.push({key:k,noteSha256:sha(r.note_text)});}
}
preserve.reading_states={beforeCount:old.reading_states.length,currentCount:rows.reading_states.length,missing:stateMissing,stateOrProgressRegressions:stateDegraded,originalNonemptyNotes,missingNotes:notesMissing};
if(stateMissing.length||stateDegraded.length||notesMissing.length)issue('reading-state-or-note-preservation',preserve.reading_states);
const paperFolderOrphans=rows.content_folders.filter(r=>r.target_type==='paper'&&!rows.folders.some(f=>f.id===r.folder_id)).map(r=>({paperId:r.target_id,folderId:r.folder_id}));
if(paperFolderOrphans.length)issue('orphan-folder-relations',{relations:paperFolderOrphans});
const oldPaperJobs=old.import_jobs.filter(r=>r.target_type==='paper'&&r.target_id);const paperJobMissing=[];const paperJobWrongTarget=[];
for(const r of oldPaperJobs){const n=rows.import_jobs.find(x=>x.id===r.id);if(!n)paperJobMissing.push(r.id);else if(n.target_type!=='paper'||n.target_id!==(map.get(r.target_id)||r.target_id))paperJobWrongTarget.push({id:r.id,expectedTarget:map.get(r.target_id)||r.target_id,currentTarget:n.target_id});}
preserve.paper_import_job_targets={beforeCount:oldPaperJobs.length,currentCount:rows.import_jobs.filter(r=>r.target_type==='paper'&&r.target_id).length,missing:paperJobMissing,changed:paperJobWrongTarget};
if(paperJobMissing.length||paperJobWrongTarget.length)issue('paper-import-job-target-preservation',{missing:paperJobMissing,changed:paperJobWrongTarget});
const baselineSeconds=old.reading_sessions.reduce((s,r)=>s+r.active_seconds,0);const currentSeconds=rows.reading_sessions.reduce((s,r)=>s+r.active_seconds,0);
if(currentSeconds<baselineSeconds)issue('lost-reading-seconds',{baselineSeconds,currentSeconds});
const archiveChecks=archive.pairs.map(pair=>({keepId:pair.keep.id,removedId:pair.removed.id,keepMatchesSnapshot:JSON.stringify(pair.keep)===JSON.stringify(old.papers.find(p=>p.id===pair.keep.id)),removedMatchesSnapshot:JSON.stringify(pair.removed)===JSON.stringify(old.papers.find(p=>p.id===pair.removed.id)),keepPresent:paperIds.has(pair.keep.id),removedAbsent:!paperIds.has(pair.removed.id),archivedRelationCounts:Object.fromEntries(Object.entries(pair.relations).map(([t,a])=>[t,a.length]))}));
if(archiveChecks.some(x=>!x.keepMatchesSnapshot||!x.removedMatchesSnapshot||!x.keepPresent||!x.removedAbsent))issue('archive-mismatch',{pairs:archiveChecks});
const foreignKeyViolations=live.prepare('PRAGMA foreign_key_check').all();if(foreignKeyViolations.length)issue('foreign-key-violations',{rows:foreignKeyViolations});
const proof={checkedAt:new Date().toISOString(),readOnly:true,database:'D:/ZhixuData/data/zhixu.db',baselineSnapshot:receipt.snapshot,expectedPaperCount:17,paperCount:rows.papers.length,initialInventoryCount:inventory.length,deduplicatedPairCount:receipt.pairs.length,missingPaperIds,unexpectedPaperIds,duplicateChecks:{identityKeys:duplicateKeys,normalizedTitles:duplicateTitles,pdfHashes:duplicatePdfHashes,pdfHashCoverage:pdfHashes.filter(x=>x.sha256).length},paperStatus,orphanPaperReferences,embeddedRemovedReferences,paperFolderOrphans,foreignKeyViolations,preservation:preserve,readingSeconds:{baseline:baselineSeconds,receiptBefore:receipt.secondsBefore,receiptAfter:receipt.secondsAfter,current:currentSeconds},postBaselineReadingActivity,archiveChecks,allowedTemporaryIncompletePaperId:scalingId,issues,success:issues.length===0};
live.exec('COMMIT');initial.exec('COMMIT');live.close();initial.close();
fs.writeFileSync(path.join(base,'library-post-dedup-verification.json'),JSON.stringify(proof,null,2));
console.log(JSON.stringify({success:proof.success,paperCount:proof.paperCount,duplicates:duplicateKeys.length+duplicateTitles.length+duplicatePdfHashes.length,incomplete:paperStatus.filter(p=>p.fidelity!=='complete'),orphanPaperReferences:orphanPaperReferences.length,readingSeconds:proof.readingSeconds,postBaselineReadingActivity,preservation:Object.fromEntries(Object.entries(preserve).map(([t,r])=>[t,{before:r.beforeCount,current:r.currentCount,missing:r.missing?.length||0,changed:r.changed?.length||0,missingNotes:r.missingNotes?.length||0}])),issues},null,2));
if(issues.length)process.exitCode=1;
