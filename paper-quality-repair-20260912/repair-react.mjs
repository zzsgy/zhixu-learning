import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));const source='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';const require=createRequire(source+'/package.json');const {parseHTML}=require('linkedom');
const {analyzePaperHtmlStructure,validatePaperTranslationStructure}=await import(pathToFileURL(source+'/lib/paper-structure.mjs'));
const id='paper_41a5fd37-f45e-406e-ae28-48e89111c1f9';const p=JSON.parse(fs.readFileSync(path.join(out,id,'record.json'),'utf8'));
const {document}=parseHTML('<main>'+p.source_html+'</main>');const root=document.querySelector('main');let removed=0;
for(const mark of [...root.querySelectorAll('sup')]){
 const wrapper=mark.parentElement;
 const outer=wrapper?.parentElement?.parentElement;
 const first=outer?.firstElementChild;
 if(wrapper?.tagName==='SPAN'&&outer?.tagName==='SPAN'&&first?.tagName==='SUP'&&first!==mark&&first.textContent===mark.textContent){mark.remove();removed++;}
}
assert.equal(removed,9,'Only the verified paired author/footnote markers may be removed');
const html=root.innerHTML;
let translated=p.full_translation_html.replace(/(<sup>([1-8])<\/sup>)\s*\2[.。]?\s*/g,'$1 ');
const expected={...analyzePaperHtmlStructure(html),sourceKind:'arxiv_html',contentScope:'fulltext',structureFidelity:'complete',structureMessage:'已逐项核对六幅唯一原图、十张表和全部附录；九组网页重复脚注标记已规范为一次引用。'};
const validation=validatePaperTranslationStructure(expected,translated);assert.equal(validation.fidelity,'complete');
const doc=parseHTML('<main>'+translated+'</main>').document;
for(const mark of ['†','1','2','3','4','5','6','7','8'])assert([...doc.querySelectorAll('sup')].some(x=>x.textContent===mark));
assert.equal(new Set([...doc.querySelectorAll('img')].map(x=>x.getAttribute('src'))).size,6);assert.equal(doc.querySelectorAll('table').length,10);
for(const s of ['3553','0.84%','1.33%','27.1','28.9','33.8'])assert(translated.includes(s),`Missing footnote content ${s}`);
fs.writeFileSync(path.join(out,'react-repaired-source.html'),html);fs.writeFileSync(path.join(out,'react-repaired-translation.html'),translated);
fs.writeFileSync(path.join(out,'react-repair-evidence.json'),JSON.stringify({id,removedDuplicateFootnoteMarkers:removed,sourceStructure:expected,validation,translationRetained:true,footnotesVerified:['author †','1','2','3','4','5','6','7','8']},null,2));
console.log(JSON.stringify({sourceStructure:expected,validation},null,2));
