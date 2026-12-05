import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const base=path.dirname(fileURLToPath(import.meta.url));
const id='paper_817b64cb-a97d-4898-87ea-25002bda09de';
const origin='http://127.0.0.1:47821';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const r=await fetch(`${origin}/api/papers/${id}`);
if(!r.ok)throw Error('GET paper failed '+r.status);
const {paper}=await r.json();
const manifest=JSON.parse(fs.readFileSync(path.join(base,'hnsw-crop-manifest.json'),'utf8'));
const documentChecks={};
for(const [label,field] of [['source','sourceHtml'],['translation','fullTranslationHtml']]){
 const local=fs.readFileSync(path.join(base,`hnsw-repaired-${label}.html`),'utf8');
 const live=paper[field];
 const {document}=parseHTML(`<html><body>${live}</body></html>`);
 const refHeading=[...document.querySelectorAll('h2')].find(e=>/8\s*(参考文献|REFERENCES)/.test(e.textContent));
 let tail='';for(let node=refHeading?.nextSibling;node;node=node.nextSibling)tail+=node.textContent+'\n';
 const refs=[...new Set([...tail.matchAll(/\[(\d{1,2})\]/g)].map(m=>Number(m[1])))].sort((a,b)=>a-b);
 documentChecks[label]={localSha256:hash(local),liveSha256:hash(live),identical:local===live,characterLength:live.length,imageCount:document.querySelectorAll('img').length,tableCount:document.querySelectorAll('table').length,referenceHeadingFound:!!refHeading,referenceNumbers:refs,all59References:refs.length===59&&refs.every((x,i)=>x===i+1),biographiesRetained:tail.includes('Yury A. Malkov')&&tail.includes('Dmitry A. Yashunin')};
}
const assets=await Promise.all(manifest.map(async item=>{
 const url=`${origin}/api/papers/${id}/assets/${item.file}`;
 const r=await fetch(url);const bytes=Buffer.from(await r.arrayBuffer());
 const sha256=hash(bytes);
 return{file:item.file,status:r.status,contentType:r.headers.get('content-type'),sha256,expectedSha256:item.sha256,sha256Matches:sha256===item.sha256,byteLength:bytes.length};
}));
const status={sourceKind:paper.sourceStructure?.sourceKind,contentScope:paper.sourceStructure?.contentScope,sourceStructureFidelity:paper.sourceStructure?.structureFidelity,fullTranslationStatus:paper.fullTranslationStatus,fullTranslationFidelity:paper.fullTranslationFidelity,fullTranslationSource:paper.fullTranslationSource,extractionError:paper.extractionError,fullTranslationError:paper.fullTranslationError};
const success=Object.values(documentChecks).every(c=>c.identical&&c.imageCount===26&&c.tableCount===3&&c.all59References&&c.biographiesRetained)&&assets.length===26&&assets.every(a=>a.status===200&&a.contentType?.startsWith('image/png')&&a.sha256Matches)&&status.sourceStructureFidelity==='complete'&&status.fullTranslationStatus==='ready'&&status.fullTranslationFidelity==='complete'&&!status.extractionError&&!status.fullTranslationError;
const receipt={checkedAt:new Date().toISOString(),paperId:id,readOnly:true,method:'GET paper JSON and 26 asset URLs only; did not open reader or mutate database.',success,documentChecks,assets,status};
fs.writeFileSync(path.join(base,'hnsw-postapply-verification.json'),JSON.stringify(receipt,null,2));
console.log(JSON.stringify({success,documentChecks,status,assets:{count:assets.length,all200PngMatchingSha256:assets.every(a=>a.status===200&&a.contentType?.startsWith('image/png')&&a.sha256Matches)}},null,2));
if(!success)process.exitCode=1;
