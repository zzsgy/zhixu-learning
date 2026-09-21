/** Headless visual QA of production PDF renderer + CSS. No database writes. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {parseHTML} from 'linkedom';
import {renderPdfTableRegion} from '../lib/ocr-service.mjs';
const [pdf,outArg,runtime]=process.argv.slice(2),out=path.resolve(outArg);
const require=createRequire(path.join(runtime,'package.json'));
const {chromium}=require('playwright');
const pages=JSON.parse(await readFile(path.join(out,'pages.json')));
const {document}=parseHTML(await readFile(path.join(out,'audit.html'),'utf8'));
const css=await readFile(new URL('../public/styles.css',import.meta.url),'utf8');
await mkdir(path.join(out,'visual'),{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
const page=await browser.newPage({viewport:{width:1200,height:1000}});
await page.goto('http://127.0.0.1:47821/api/health');
page.on('console',message=>{if(message.type()==='error')console.log('browser-error',message.text().slice(0,180));});
const results=[];
for(const number of (process.env.PDF_VISUAL_PAGES || '36,37,38,39,46,47,51,52,53,81,83,88,90,92,93,95,104,195,213,225,229,246,282').split(',').map(Number)) {
  const data=pages[number],node=document.querySelector(`#page-${number}`).cloneNode(true);
  for(const image of node.querySelectorAll('img')) {
    const url=new URL(image.getAttribute('src'),'http://localhost');
    const region=data.figureRegions[Number(url.searchParams.get('region'))];
    if(region)image.setAttribute('src','data:image/png;base64,'+(await renderPdfTableRegion(pdf,number,region)).toString('base64'));
  }
  await page.setContent(`<!doctype html><html data-theme="light" data-reading-theme="paper"><meta charset="utf-8"><style>${css}</style><style>body{display:block;padding:36px}.reader.is-pdf-reader{display:block;width:100%;max-width:1000px;margin:auto}.readable-content{padding:0!important}article>h2{font:16px sans-serif;border-bottom:1px solid #aaa}</style><body><div class="reader is-pdf-reader"><main class="readable-content">${node.outerHTML}</main></div></body></html>`);
  await page.addScriptTag({path:path.resolve('node_modules/katex/dist/katex.min.js')});
  await page.addScriptTag({path:path.resolve('node_modules/katex/dist/contrib/auto-render.min.js')});
  await page.addStyleTag({content:(await readFile('node_modules/katex/dist/katex.min.css','utf8')).replaceAll('url(fonts/','url(http://127.0.0.1:47821/vendor/katex/fonts/')});
  await page.evaluate(()=>renderMathInElement(document.body,{delimiters:[{left:'\\(',right:'\\)',display:false},{left:'\\[',right:'\\]',display:true}],throwOnError:false}));
  await page.evaluate(()=>Promise.all([...document.images].map(img=>img.decode().catch(()=>{}))));
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:path.join(out,'visual',`${number}-reading.png`),fullPage:true});
  await writeFile(path.join(out,'visual',`${number}-original.png`),await renderPdfTableRegion(pdf,number,{x:0,y:0,width:data.pageWidth,height:data.pageHeight}));
  results.push({page:number,...await page.evaluate(()=>({horizontalOverflow:document.documentElement.scrollWidth>innerWidth,brokenImages:[...document.images].filter(i=>!i.naturalWidth).length,codeBlocks:document.querySelectorAll('pre').length,math:document.querySelectorAll('.katex').length,rawMath:[...document.querySelectorAll('p')].filter(p=>!p.closest('pre')&&/\\\(|\\\[/.test(p.innerText)).map(p=>p.innerText)}))});
  console.log('visual',number);
}
await writeFile(path.join(out,'visual','results.json'),JSON.stringify(results,null,2));
await browser.close();
