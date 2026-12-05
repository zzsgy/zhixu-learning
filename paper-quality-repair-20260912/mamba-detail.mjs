import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
const root=path.dirname(fileURLToPath(import.meta.url));const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');const {parseHTML}=require('linkedom');
const load=f=>parseHTML('<main>'+fs.readFileSync(path.join(root,f),'utf8')+'</main>').document.querySelector('main');
const source=load('2312.00752v2-source.html'),old=load('candidate_22b41b7a-d847-409d-be2a-544598fc63a2/source.html'),zh=load('candidate_22b41b7a-d847-409d-be2a-544598fc63a2/translation.html');
for(const el of source.querySelectorAll('figcaption')){const f=el.closest('figure'); const m=el.textContent.trim().match(/^(Figure|Table|Algorithm)\s+(\d+)/);if(m&&f.querySelectorAll('table').length && (!old.querySelectorAll('figcaption')[0]||['Figure11','Figure14','Figure15','Figure16','Table2','Table3','Table4','Table6','Table7'].includes(m[1]+m[2]))){console.log(m[0],f.outerHTML);}}
for(const e of source.querySelectorAll('table'))if(!e.closest('figure')&&/Blocks/.test(e.textContent)){console.log('UNNUMBERED',e.outerHTML,'PREV',e.parentElement.previousElementSibling?.textContent,'PARENT',e.parentElement.outerHTML.slice(0,250));}
for(const [name,main] of [['source',source],['old',old],['zh',zh]]){
console.log(name,'START',main.innerHTML.slice(0,2600));
console.log(name,'SMALL', [...main.querySelectorAll('p,li')].filter(e=>/100K|10 万|10万|1M|100 万/.test(e.textContent)).map(e=>e.textContent).slice(0,15));
}
