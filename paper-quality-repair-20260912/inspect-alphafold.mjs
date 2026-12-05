import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';import {createRequire} from 'node:module';
const out=path.dirname(fileURLToPath(import.meta.url));const source='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';process.env.ZHIXU_DATA_DIR=out+'/isolated-data';
const require=createRequire(source+'/package.json');const {parseHTML}=require('linkedom');const parser=await import(pathToFileURL(source+'/lib/article-parser.mjs'));
const {response}=await parser.fetchPublicResource('https://www.nature.com/articles/s41586-021-03819-2',{timeoutMs:45000},'AlphaFold原文');if(!response.ok)throw new Error('HTTP '+response.status);
const raw=await response.text();fs.writeFileSync(out+'/alphafold-raw.html',raw);const {document}=parseHTML(raw);
console.log(JSON.stringify([...document.querySelectorAll('figure')].map(f=>({id:f.id,caption:f.textContent.replace(/\s+/g,' ').slice(0,100),imgs:[...f.querySelectorAll('img')].map(i=>i.getAttribute('src'))})),null,2));
