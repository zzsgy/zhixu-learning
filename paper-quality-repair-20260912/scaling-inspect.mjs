import fs from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url));
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const source=fs.readFileSync(path.join(dir,'2512.08296v3-source.html'),'utf8');
const zh=fs.readFileSync(path.join(dir,'candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee/translation.html'),'utf8');
for(const [name,html] of [['en',source],['zh',zh]]){
 const {document}=parseHTML(`<main>${html}</main>`);
 const blocks=[...document.querySelectorAll('p,h1,h2,h3,h4,h5,h6,figcaption,table')].filter(n=>!n.parentElement.closest('table'));
 fs.writeFileSync(path.join(dir,`scaling-${name}-blocks.json`),JSON.stringify(blocks.map((n,i)=>({i,tag:n.tagName,text:n.textContent,html:n.outerHTML})),null,2));
 console.log(name,blocks.length,[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(n=>n.textContent).join('\n'));
 console.log(name,'figures',[...document.querySelectorAll('figure')].map(n=>({caption:n.querySelector('figcaption')?.textContent,imgs:[...n.querySelectorAll('img')].map(i=>i.src)})));
}
