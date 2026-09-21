/** Read-only whole-book audit using the production extractor and renderer. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {extractPdfReadingStructure} from '../lib/extractor.mjs';
import * as semantics from '../public/reading-semantics.js';
import {buildSingleColumnPdfFlow} from '../public/pdf-reading-flow.js';
import * as figures from '../lib/pdf-reading-layout.mjs';
import * as presentation from '../lib/pdf-page-presentation.mjs';
const pdf=process.argv[2],out=path.resolve(process.argv[3]||'.test-data/pdf-audit');
if(!pdf) throw Error('Usage: node scripts/audit-pdf-reading.mjs SOURCE.pdf OUTPUT_DIR');
await mkdir(out,{recursive:true});
const extraction=await extractPdfReadingStructure(await readFile(pdf));
const server=(await readFile(new URL('../server.mjs',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const start=server.indexOf('function createPdfStructuredPages('),end=server.indexOf('\n}\n',start)+2;
const selector=vm.createContext({...figures,...presentation});
vm.runInContext(server.slice(start,end)+';globalThis.select=createPdfStructuredPages',selector);
const pages=selector.select(extraction.pageLayouts,{});
const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const {document}=parseHTML('<html><body></body></html>');
const context=vm.createContext({document,...semantics,buildSingleColumnPdfFlow,applicationState:{selectedDocument:{id:'audit-book'}}});
vm.runInContext(app.slice(app.indexOf('function createTextElement'),app.indexOf('const progressiveReadableChunkSize'))+';globalThis.render=createStructuredPdfPage',context);
vm.runInContext(app.slice(app.indexOf('const codeKeywords'),app.indexOf('/** 释放连续文档的滚动定位状态'))+';globalThis.enhance=enhanceReadingSemantics',context);
const compact=s=>String(s).replace(/\s/g,'');
const findings=[],stats={pages:0,sourcePanels:0,renderedPanels:0,figures:0,formulas:0,tables:0,sourceWarnings:0};
const html=[];
for(const [number,data] of Object.entries(pages)) {
  const node=context.render(Number(number),data);
  context.enhance(node);
  stats.pages++;stats.sourcePanels+=data.sourceBlocks.length;
  stats.renderedPanels+=node.querySelectorAll('pre').length;
  stats.figures+=node.querySelectorAll('figure').length;
  stats.formulas+=node.querySelectorAll('figure.is-formula').length;
  stats.tables+=node.querySelectorAll('figure.is-table').length;
  if(data.sourceLayoutWarning){stats.sourceWarnings++;findings.push({page:number,kind:'source-warning',message:data.sourceLayoutWarning});}
  const flow=buildSingleColumnPdfFlow(data,data.figureRegions);
  const visible=flow.filter(b=>b.type==='text').flatMap(b=>b.lines);
  for(const block of data.sourceBlocks) {
    const lines=visible.filter(l=>l.sourceBlock===block.id);
    if(!lines.length)continue;
    const matching=[...node.querySelectorAll('pre')].filter(pre=>lines.every(l=>compact(pre.textContent).includes(compact(l.text))));
    if(matching.length!==1)findings.push({page:number,kind:'fragmented-source-panel',block:block.id,lines:lines.map(l=>l.text)});
  }
  for(const pre of node.querySelectorAll('pre')) {
    const lines=visible.filter(l=>compact(pre.textContent).includes(compact(l.text)));
    if(lines.some(l=>!l.sourceBlock&&l.sourceStyle&&/[\u4e00-\u9fff]{12}/.test(l.text)&&!l.monospace))
      findings.push({page:number,kind:'review-prose-in-code',text:pre.textContent});
  }
  for(const line of visible) {
    // Lists remove their marker; captions may be represented by the original crop.
    const text=compact(line.text).replace(/^(?:\d{1,2}[.)、]|[•·●])/,'');
    if(text.length>12&&!compact(node.textContent).includes(text))findings.push({page:number,kind:'review-content-coverage',text:line.text});
  }
  html.push(`<article id="page-${number}"><h2>原文物理页 ${number}</h2>${node.outerHTML}</article>`);
}
await writeFile(path.join(out,'audit.json'),JSON.stringify({source:pdf,stats,findings},null,2));
await writeFile(path.join(out,'pages.json'),JSON.stringify(pages));
await writeFile(path.join(out,'audit.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><link rel="stylesheet" href="http://127.0.0.1:47821/styles.css"><style>body{display:block;padding:36px}.reader.is-pdf-reader{display:block;max-width:1000px;margin:auto}article{margin-bottom:70px}article>h2{font:16px sans-serif;color:#758575;border-bottom:1px solid #aaa}.readable-content{padding:0!important}pre{overflow:auto}</style><body><div class="reader is-pdf-reader"><main class="readable-content">${html.join('')}</main></div></body></html>`);
console.log(JSON.stringify({output:out,stats,findings:findings.length,byKind:findings.reduce((a,f)=>(a[f.kind]=(a[f.kind]||0)+1,a),{})},null,2));
