import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const out=path.dirname(fileURLToPath(import.meta.url));
const source='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
process.env.ZHIXU_DATA_DIR=path.join(out,'isolated-data');
process.env.ZHIXU_DISABLE_CODEX_WORKER='1';
const require=createRequire(source+'/package.json');
const {parseHTML}=require('linkedom');
const parser=await import(pathToFileURL(source+'/lib/article-parser.mjs'));
const {analyzePaperHtmlStructure}=await import(pathToFileURL(source+'/lib/paper-structure.mjs'));
const targets=process.argv.slice(2);
await Promise.all(targets.map(async arxiv=>{
  for(const domain of ['arxiv.org','ar5iv.labs.arxiv.org']){
    const url=`https://${domain}/html/${arxiv}`;
    try{
      const {response,finalUrl}=await parser.fetchPublicResource(url,{timeoutMs:45000},'论文结构化正文');
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const raw=(await parser.readLimitedResponseBytes(response,12*1024*1024,'论文结构化正文')).toString('utf8');
      fs.writeFileSync(path.join(out,`${arxiv}-raw.html`),raw);
      const {document}=parseHTML(raw);
      const root=document.querySelector('article.ltx_document,main.ltx_document,.ltx_document,article,main');
      if(!root)throw new Error('No article');
      const rawImages=[...root.querySelectorAll('img')].map(i=>({src:i.getAttribute('src'),alt:i.getAttribute('alt')}));
      parser.normalizeLegacyHtmlImages(document);parser.normalizeArticleMath(document);
      const clean=parser.sanitizeArticleHtml(root.innerHTML,finalUrl);
      fs.writeFileSync(path.join(out,`${arxiv}-source.html`),clean.html);
      fs.writeFileSync(path.join(out,`${arxiv}-source.txt`),clean.text);
      const summary={url:finalUrl,rawImages,structure:analyzePaperHtmlStructure(clean.html),textLength:clean.text.length};
      fs.writeFileSync(path.join(out,`${arxiv}-source.json`),JSON.stringify(summary,null,2));
      console.log(JSON.stringify({arxiv,...summary}));return;
    }catch(e){console.log(JSON.stringify({url,error:e.message}));}
  }
}));
