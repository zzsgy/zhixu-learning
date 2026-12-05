import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const root='C:/Users/1、、、/Documents/ChatGPT/知序/paper-quality-repair-20260912';
for(const lang of ['source','translation']){
 const html=fs.readFileSync(`${root}/paper_817b64cb-a97d-4898-87ea-25002bda09de/${lang}.html`,'utf8');
 const {document}=parseHTML(`<html><body>${html}</body></html>`);
 const nodes=[...document.body.children].map((e,i)=>({i,tag:e.tagName,text:e.textContent,html:e.outerHTML}));
 fs.writeFileSync(`${root}/hnsw-${lang}-nodes.json`,JSON.stringify(nodes,null,2));
 console.log(lang, nodes.length);
 for(const e of nodes)if(/^(图\s*\d|表\s*\d|算法\s*\d)|4\.2|E\[|exp|bytes_per_link|TABLE|Fig\.\s*[0-9]/.test(e.text)&& e.text.length<4500)console.log(e.i,e.tag,e.text.slice(0,2200));
}
