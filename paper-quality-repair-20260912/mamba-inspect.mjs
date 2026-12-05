import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=path.dirname(fileURLToPath(import.meta.url));
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const id='candidate_22b41b7a-d847-409d-be2a-544598fc63a2';
const files={oldSource:id+'/source.html',zh:id+'/translation.html',source:'2312.00752v2-source.html',raw:'2312.00752v2-raw.html'};
for(const [name,file] of Object.entries(files)){
 const html=fs.readFileSync(path.join(root,file),'utf8');const {document}=parseHTML('<main>'+html+'</main>');
 const figures=[...document.querySelectorAll('figcaption')].map(c=>{const f=c.closest('figure');return {caption:c.textContent.replace(/\s+/g,' ').slice(0,500), images:[...f?.querySelectorAll('img')||[]].filter(i=>i.closest('figure')===f).map(i=>i.getAttribute('src')),tables:f?.querySelectorAll('table').length, htmlLength:f?.outerHTML.length};});
 const captions=[...document.querySelectorAll('p,figcaption,h1,h2,h3,h4')].filter(e=>/^(图\s*\d+[：:（(]|表\s*\d+[：:（(]|算法\s*\d+|Algorithm\s*\d+)/.test(e.textContent.trim())).map(e=>({tag:e.tagName,text:e.textContent.replace(/\s+/g,' ').slice(0,1000), next:e.nextElementSibling?.outerHTML.slice(0,300)}));
 const headings=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(e=>e.textContent.replace(/\s+/g,' '));
 const result={file,figures,captions,headings,tables:[...document.querySelectorAll('table')].map(e=>({rows:e.querySelectorAll('tr').length,cols:e.querySelector('tr')?.children.length,text:e.textContent.replace(/\s+/g,' ').slice(0,200),parent:e.parentElement.tagName})),mathCount:[...html.matchAll(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)].length};
 fs.writeFileSync(path.join(root,`mamba-${name}-inspection.json`),JSON.stringify(result,null,2));
 console.log(name,JSON.stringify(result));
}
