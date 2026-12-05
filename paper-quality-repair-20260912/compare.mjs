import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
const out=path.dirname(fileURLToPath(import.meta.url));const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');const {parseHTML}=require('linkedom');
function load(p){return JSON.parse(fs.readFileSync(path.join(out,p),'utf8'));}
const id='candidate_22b41b7a-d847-409d-be2a-544598fc63a2';
const a=load(`${id}/source-assets.json`).formulas,b=load(`${id}/translation-assets.json`).formulas;
let n=a.length,m=b.length;const dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=a[i].value===b[j].value?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
const diffs=[];let i=0,j=0;while(i<n||j<m){if(i<n&&j<m&&a[i].value===b[j].value){i++;j++;}else if(i<n&&(j===m||dp[i+1][j]>=dp[i][j+1])){diffs.push({kind:'missing',index:i,translationIndex:j,...a[i++]});}else{diffs.push({kind:'added',index:j,...b[j++]});}}
console.log('MAMBA MATH',JSON.stringify(diffs));fs.writeFileSync(path.join(out,'mamba-math-diff.json'),JSON.stringify(diffs,null,2));
for(const arxiv of ['2512.08296v3','2312.00752v2']){
 const {document}=parseHTML('<main>'+fs.readFileSync(path.join(out,arxiv+'-source.html'),'utf8')+'</main>');
 const figures=[...document.querySelectorAll('figure')].map((e,i)=>({i,caption:e.querySelector('figcaption')?.textContent.replace(/\s+/g,' ').slice(0,1600),imgs:[...e.querySelectorAll('img')].map(x=>x.getAttribute('src')),tables:e.querySelectorAll('table').length,html:e.outerHTML.slice(0,500)}));
 fs.writeFileSync(path.join(out,arxiv+'-figures.json'),JSON.stringify(figures,null,2));
 console.log(arxiv,JSON.stringify(figures.map(({html,...f})=>({...f,caption:f.caption?.slice(0,240)}))));
}
for(const id of ['candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee','paper_817b64cb-a97d-4898-87ea-25002bda09de','paper_e261eef3-82e3-4fab-8b57-c8f2221dd107']){
 const p=load(id+'/record.json');const {document}=parseHTML('<main>'+p.full_translation_html+'</main>');
 console.log(id,'captions',JSON.stringify([...document.querySelectorAll('p,figcaption,h1,h2,h3,h4')].filter(e=>/^(图|表|扩展数据|补充|附录)/.test(e.textContent.trim())).map(e=>e.textContent.slice(0,350))));
}
for(const pair of [['paper_e261eef3-82e3-4fab-8b57-c8f2221dd107','paper_2c1f8519-6c09-41bf-b0da-f51a465306ca'],['paper_cfe9f0bf-e5fc-4f74-9399-ce8b0cae4f86','paper_8e68cd62-98c2-42dc-8d1e-064eccb81981']]){const [p,q]=pair.map(id=>load(id+'/record.json'));console.log('BODY_EQUAL',pair,p.full_translation_html===q.full_translation_html);}
