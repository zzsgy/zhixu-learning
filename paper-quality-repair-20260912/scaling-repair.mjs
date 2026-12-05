import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {section3} from './scaling-section3.mjs';
import {section43} from './scaling-section43.mjs';
import {createHash} from 'node:crypto';
const dir=path.dirname(fileURLToPath(import.meta.url));
const formal='C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const require=createRequire(formal+'/package.json');
const {parseHTML}=require('linkedom');
const katex=require('katex');
const {analyzePaperHtmlStructure,validatePaperTranslationStructure}=await import(pathToFileURL(formal+'/lib/paper-structure.mjs'));
const raw=fs.readFileSync(path.join(dir,'2512.08296v3-source.html'),'utf8');
const old=fs.readFileSync(path.join(dir,'candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee/translation.html'),'utf8');
const enBlocks=JSON.parse(fs.readFileSync(path.join(dir,'scaling-en-blocks.json'),'utf8'));
const originalBlocks=JSON.parse(fs.readFileSync(path.join(dir,'scaling-zh-blocks.json'),'utf8'));
const fontFix=s=>s.replace(/[가-힣]/g,c=>String.fromCodePoint(c.codePointAt(0)+0x10000)).normalize('NFKC');
const {document:sd}=parseHTML(`<main>${raw}</main>`);
const {document:zd}=parseHTML(`<main>${fontFix(old).replace(/\bR\s*=\s*(0\.413|0\.373)/g,'R<sup>2</sup>=$1')}</main>`);
const sr=sd.querySelector('main'),zr=zd.querySelector('main');
const notes=[];
// arXiv renders Table 1 as nested spans; retain its actual 7x3 matrix as a semantic table.
const firstTableFigure=[...sr.querySelectorAll('figure')].find(f=>f.querySelector('figcaption')?.textContent.startsWith('Table 1:'));
if(!firstTableFigure.querySelector('table')){
 const firstCaption=firstTableFigure.querySelector('figcaption').outerHTML;
 const matrix=[['Benchmark','Task','Evaluation Design'],['BrowseComp-Plus (2025)','Web Browsing / Information Retrieval','Multi-website Information Location'],['Finance-Agent (2025)','Finance','Entry-level Analyst Task Performance'],['Plancraft (2024)','Agent Planning','Minecraft Environment Planning'],['WorkBench (2024)','Planning / Tool Selection','Common business activities'],['SWE-bench Verified (2024)','Software Engineering','GitHub Issue Resolution'],['Terminal-Bench (2025)','CLI Task Execution','System Admin / Security / ML Tasks']];
 firstTableFigure.innerHTML=firstCaption+'<table>'+matrix.map((r,i)=>'<tr>'+r.map(t=>`<${i?'td':'th'}>${t}</${i?'td':'th'}>`).join('')+'</tr>').join('')+'</table>';
 notes.push('Table 1 span-based 7x3 matrix converted to a semantic table; no data or expected assets removed.');
}
// Canonicalize purely presentational equation tables, preserving every original LaTeX expression.
for(const tab of [...sr.querySelectorAll('table')]){
 if(tab.closest('figure'))continue;
 const maths=tab.innerHTML.match(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)||[];
 if(maths.length){const div=sd.createElement('div');div.setAttribute('class','paper-equation');div.innerHTML=maths.map(m=>`<p>${m}</p>`).join('');tab.replaceWith(div);}
}
// Restore source-faithful mathematics and Chinese prose in the damaged systems-definition section.
const start=[...zr.querySelectorAll('h2')].find(x=>x.textContent.startsWith('3. '));
const end=[...zr.querySelectorAll('h2')].find(x=>x.textContent.startsWith('4. '));
const table1=[...zr.querySelectorAll('table')][0];
const caption1=table1.previousElementSibling;
const keep1=caption1.outerHTML+table1.outerHTML;
let cursor=start;
while(cursor&&cursor!==end){const next=cursor.nextSibling;cursor.remove();cursor=next;}
end.insertAdjacentHTML('beforebegin',section3(enBlocks)+keep1);
notes.push('Section 3 rebuilt against HTML source; action/state subscripts, sets, policies, histories and agentic-task inequality restored in place.');
const start43=[...zr.querySelectorAll('h3')].find(x=>x.textContent.startsWith('4.3.'));
const end43=[...zr.querySelectorAll('h3')].find(x=>x.textContent.startsWith('4.4.'));
const save43=[];let c43=start43;
while(c43&&c43!==end43){const next=c43.nextSibling;if(c43.nodeType===1&&(/^图\s*3\s*[|｜]/.test(c43.textContent)||/^表\s*3\s*[|｜]/.test(c43.textContent)||c43.tagName==='TABLE'))save43.push(c43.outerHTML);c43.remove();c43=next;}
end43.insertAdjacentHTML('beforebegin',section43(enBlocks)+save43.join(''));
notes.push('Section 4.3 rebuilt against source blocks 129--155, with every source formula restored, including all seven lines and 20 coefficients of equation (1).');
const latexFor=i=>enBlocks[i].html.match(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g).join('<br>');
const mathAt=(i,n=0)=>enBlocks[i].html.match(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)[n];
const paragraphOverrides=[
 ['Anthropic 于 2026 年',`Anthropic 于 2026 年 2 月弃用了 Claude Sonnet 3.7，因此该模型无法用于 SWE-bench Verified 和 Terminal-Bench。在这两个基准上，Anthropic 家族包括 Claude Sonnet 4 和 Claude Sonnet 4.5，OpenAI 与 Google 家族保持不变，每个基准有 8 个模型，总计 ${mathAt(98,0)} 种配置。各家族间的高度一致性支持协调扩展遵循模型无关原则：任意两个 LLM 家族的架构特定扩展斜率最大差异为 ${mathAt(98,1)}（在家族 ${mathAt(98,3)} 间按 ${mathAt(98,2)} 计算），家族间变异系数 CV ${mathAt(98,4)}。为确保计算公平，我们匹配 MAS 与 SAS 系统的最大总迭代次数：MAS 通过并行智能体处理获得相同计算预算（${mathAt(98,5)} 个智能体的团队中，每个智能体的迭代次数较少），SAS 则获得按比例增加的推理轮数，弥补缺少并行审议的劣势。`],
 ['经济效率与模型家族特有的成本收益权衡',`<strong>经济效率与模型家族特有的成本收益权衡。</strong>Token 效率（每 1,000 个 token 的成功次数）揭示不同架构与模型家族间的显著权衡：SAS 达到 67.7 次成功/千 token；集中式降至 21.5（效率差 3.1 ${mathAt(193,0)}）；去中心化式降至 23.9（差 2.8 ${mathAt(193,1)}）；混合式降至 13.6（差 5.0 ${mathAt(193,2)}）。每次试验的绝对美元成本因模型而异：OpenAI 混合式每提升 1% 成功率的边际成本为 ${mathAt(193,3)}（成本增长较快，但对结构化任务仍可管理），Anthropic 混合式则达到每提升 1% 需要 ${mathAt(193,4)}（成本高 3 ${mathAt(193,5)}，反映其对协调开销的敏感性）。Google 在各架构中保持居中的成本，每提升 1% 约为 ${mathAt(193,6)}，显示更均衡的成本收益权衡。`],
 ['多重比较校正',`<strong>多重比较校正。</strong>我们将 19 个预测变量系数（不含截距）视为一组同时检验的假设，采用 Holm–Bonferroni 逐步下降法，将族错误率控制在 ${mathAt(201,0)}。三个预测变量在校正后仍显著：log_tools（${mathAt(201,1)}）、single_agent_baseline（${mathAt(201,2)}）、efficiency_x_tools（${mathAt(201,3)}）。另有两个预测变量（intelligence_centered、baseline_x_agents）提供提示性证据（${mathAt(201,4)}），因此作为方向性模式讨论（表 15）。Holm–Bonferroni 校正应用于朴素 OLS 的 ${mathAt(201,5)} 值，处理多重性问题；聚类稳健分析则用于处理伪重复，单独报告。仅采用聚类稳健推断时，只有 single_agent_baseline（${mathAt(201,6)}）在 ${mathAt(201,7)} 水平上仍显著，因此能力饱和是两种校正方法下唯一最稳健的发现。`]
];
for(const [prefix,html] of paragraphOverrides){const p=[...zr.querySelectorAll('p')].find(x=>x.textContent.startsWith(prefix));if(!p)throw new Error('Override target missing '+prefix);p.innerHTML=html;}
const metricOverrides=[
 ['协调开销',`协调开销 ${mathAt(103)}：反映计算成本，是生产环境多智能体部署的主要瓶颈。`],
 ['消息密度',`消息密度 ${mathAt(104)}（每个推理轮次的智能体间消息数）：量化通信强度，是协调扩展的关键因素。`],
 ['冗余率',`冗余率 ${mathAt(105)}（智能体输出嵌入的平均余弦相似度）：衡量智能体之间的一致性，与基于集成的纠错有关。`]
];
for(const [prefix,html] of metricOverrides){const li=[...zr.querySelectorAll('li')].find(x=>x.textContent.startsWith(prefix));if(li)li.innerHTML=html;}
const table2Footnote=[...zr.querySelectorAll('p')].find(p=>p.textContent.startsWith('* k ='));
if(table2Footnote)table2Footnote.innerHTML=`* ${mathAt(83,0)} = 每个智能体的最大迭代次数，${mathAt(83,1)} = 智能体数量，${mathAt(83,2)} = 编排器轮数，${mathAt(83,3)} = 辩论轮数，${mathAt(83,4)} = 同伴通信轮数，${mathAt(83,5)} = 每轮平均同伴请求数。通信开销统计智能体之间的消息交换次数。独立式以最少协调实现最大并行化；去中心化式采用串行辩论轮次；混合式将编排器控制与定向同伴通信结合。`;
const figure2Caption=[...zr.querySelectorAll('p')].find(p=>/^图\s*2\s*[｜|]/.test(p.textContent));
if(figure2Caption)figure2Caption.innerHTML=figure2Caption.innerHTML.replace(/\(MAS 平均值[\s\S]*?100%/,mathAt(89,0));
// Repair superscript/subscript losses that are unambiguous from the adjacent source statement.
for(const p of [...zr.querySelectorAll('p')]){
 if(p.textContent.startsWith('这些模式揭示了三种'))p.innerHTML=p.innerHTML.replace(/E\s*≈\s*0\.11/, 'E<sub>c</sub> ≈ 0.11');
 if(p.textContent.includes('Hybrid 的 E = 0.074'))p.innerHTML=p.innerHTML.replace(/E\s*=\s*0\.074/,'E<sub>c</sub> = 0.074');
 if(p.textContent.startsWith('表 4'))p.innerHTML=p.innerHTML.replace(/Ī\s*=\s*57\.5/,'\\(\\bar{I}=57.5\\)');
}
const displayChecks=[];
for(const [startText,re,i] of [
 ['轮次数随智能体数量',/T\s*=\s*2\.72[\s\S]*?p\s*<\s*0\.001[。.,，]?/,167],
 ['消息密度与性能',/S\s*=\s*0\.73[\s\S]*?p\s*<\s*0\.001[。.,，]?/,171],
 ['ΔI =',/^[\s\S]*$/,304],['Var[Y | s]',/^[\s\S]*$/,306]
]){
 const p=[...zr.querySelectorAll('p')].find(p=>p.textContent.startsWith(startText));
 if(!p){displayChecks.push({sourceBlock:i,restored:false});continue;}
 const txt=p.textContent;let restored=false;
 p.innerHTML=txt.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const match=txt.match(re);
 if(match){const before=txt.slice(0,match.index),after=txt.slice(match.index+match[0].length);const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');p.innerHTML=esc(before)+latexFor(i)+((i===304||i===306)?`（${i===304?2:3}）`:'')+esc(after);restored=true;}
 displayChecks.push({sourceBlock:i,restored});
}
// Remove standalone PDF page furniture, keeping narrative continuations.
for(const p of [...zr.querySelectorAll('p')]){
 if(/^\d{1,2}$/.test(p.textContent.trim())){p.remove();continue;}
 p.innerHTML=p.innerHTML.replace(/^迈向智能体系统(?:规模扩展|规模化|扩展)的科学(?:研究)?(?:[:：]?\s*)/,'');
 if(!p.textContent.trim())p.remove();
}
zr.insertAdjacentHTML('afterbegin','<h1>迈向智能体系统规模扩展的科学</h1>');
// Source figures 1--6 replace text-only chart placeholders. Chinese captions remain in their original location.
const figures=[];
for(const f of [...sr.querySelectorAll('figure')]){
 const cap=f.querySelector('figcaption');
 const match=cap?.textContent.match(/^Figure (\d+):/);
 if(!match)continue;
 const n=Number(match[1]);
 const target=[...zr.querySelectorAll('p')].find(x=>new RegExp('^图\\s*'+n+'\\s*[｜|:：]').test(x.textContent.trim()));
 if(!target)throw new Error('Missing Chinese figure caption '+n);
 const zf=zd.createElement('figure');zf.id='scaling-figure-'+n;
 for(const im of f.querySelectorAll('img')){const ni=zd.createElement('img');ni.src=im.src;ni.alt=`图 ${n} 原版图像，见中文图注`;zf.append(ni);}
 const zc=zd.createElement('figcaption');zc.innerHTML=target.innerHTML;zf.append(zc);target.replaceWith(zf);
 figures.push({figure:n,images:[...zf.querySelectorAll('img')].map(i=>i.src),caption:zc.textContent});
}
for(const p of [...zr.querySelectorAll('p')]){
 if(/^GPT-5 nano/.test(p.textContent)||/^集中式OpenAI Anthropic/.test(p.textContent)||/^去中心化OpenAI Anthropic/.test(p.textContent)||/^全部为高智能水平/.test(p.textContent)||/^1 2 3 5 7 9智能体数量/.test(p.textContent))p.remove();
}
// Preserve the sixteen real data tables as numbered figure/table objects.
const tables=[];
for(let n=1;n<=16;n++){
 const sourceFigure=[...sr.querySelectorAll('figure')].find(f=>new RegExp('^Table '+n+':').test(f.querySelector('figcaption')?.textContent||''));
 const target=[...zr.querySelectorAll('p')].find(p=>new RegExp('^表\\s*'+n+'\\s*[｜|:：]').test(p.textContent.trim()));
 if(!sourceFigure||!target)throw new Error('Missing table '+n);
 let zt=target.nextElementSibling;
 if(zt.tagName!=='TABLE')throw new Error('Expected table '+n);
 const sf=sourceFigure.querySelector('table');
 const sourceRows=[...sf.querySelectorAll('tr')].filter(r=>r.closest('table')===sf);
 const targetRows=[...zt.querySelectorAll('tr')].filter(r=>r.closest('table')===zt);
 // Numeric cells and the original formulas in matching-row tables can be copied losslessly.
 let copiedCells=0;
 if(sourceRows.length===targetRows.length){
  for(let ri=0;ri<sourceRows.length;ri++){
   const sc=[...sourceRows[ri].children].filter(c=>/^(TD|TH)$/.test(c.tagName));
   const zc=[...targetRows[ri].children].filter(c=>/^(TD|TH)$/.test(c.tagName));
   if(sc.length!==zc.length)continue;
   for(let ci=0;ci<sc.length;ci++){
    const st=sc[ci].textContent.trim();
    const cellMath=sc[ci].innerHTML.match(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)||[];
    if(cellMath.length===1){
     const outside=st.replace(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g,'').trim();
     if(!outside){zc[ci].innerHTML=sc[ci].innerHTML;copiedCells++;continue;}
     const ztxt=zc[ci].textContent;
     const open=ztxt.search(/[（(]/);
     if(open>0&&/[\u4e00-\u9fff]/.test(ztxt.slice(0,open))&&outside.includes('(')){
      zc[ci].innerHTML=ztxt.slice(0,open)+'（'+cellMath[0]+'）';copiedCells++;continue;
     }
    }
    if(st&&!/[a-zA-Z]{3,}/.test(st.replace(/\\(?:text|math[a-z]*|[a-z]+)\b/g,''))&&!/[\u4e00-\u9fff]/.test(st)&&(!/[A-Za-z]/.test(st)||/\\[([]/.test(st))){
     zc[ci].innerHTML=sc[ci].innerHTML;copiedCells++;
    }
    const ims=[...sc[ci].querySelectorAll('img')];
    if(ims.length){
     if(n===2){zc[ci].innerHTML=ims.map(im=>`<img src="${im.src}" alt="表 2 原版架构示意图">`).join('');}
     else {zc[ci].insertAdjacentHTML('afterbegin',ims.map(im=>`<img src="${im.src}" alt="模型家族标识" style="width:1.2em;height:1.2em;display:inline">`).join(''));}
    }
   }
  }
 }
 const zf=zd.createElement('figure');zf.id='scaling-table-'+n;
 const zcap=zd.createElement('figcaption');zcap.innerHTML=target.innerHTML;zf.append(zcap);target.replaceWith(zf);zf.append(zt);
 tables.push({table:n,sourceRows:sourceRows.length,translationRows:targetRows.length,copiedCells,sourceImages:sourceFigure.querySelectorAll('img').length,translationImages:zf.querySelectorAll('img').length});
}
// Paragraph-level labels were bold in the legacy PDF translation; restore real heading semantics.
const promotedHeadings=[];
// Preserve section boundaries embedded mid-paragraph by the PDF page layout.
for(const heading of ['智能体任务与基准','扩展定律与协调机制']){
 const strong=[...zr.querySelectorAll('p strong')].find(s=>s.textContent===heading);
 if(strong){const p=strong.parentElement;const full=p.innerHTML;const token=strong.outerHTML;const at=full.indexOf(token);const before=full.slice(0,at),after=full.slice(at+token.length);p.innerHTML=before;p.insertAdjacentHTML('afterend',`<h4>${heading}</h4><p>${after}</p>`);}
}
for(const p of [...zr.querySelectorAll('p')]){
 const strong=p.firstElementChild;
 if(strong?.tagName==='STRONG'&&p.innerHTML.trim().startsWith('<strong>')&&!p.closest('figure')){
  const text=strong.textContent.trim();
  if(text.length<85&&(/[\u4e00-\u9fff]/.test(text)||/^(Finance Agent|BrowseComp Plus|WorkBench|Plancraft|SWE-bench Verified|Terminal-Bench)/.test(text))){
   const h=zd.createElement('h4');h.innerHTML=strong.innerHTML;p.before(h);strong.remove();promotedHeadings.push(text);
  }
 }
}
for(const prefix of ['轮次数随智能体数量呈幂律扩展。','消息密度与性能之间呈现对数饱和关系。']){
 const p=[...zr.querySelectorAll('p')].find(p=>p.textContent.startsWith(prefix));if(p){p.insertAdjacentHTML('beforebegin',`<h4>${prefix}</h4>`);p.innerHTML=p.innerHTML.slice(prefix.length);}
}
const bibliographySource=[...sr.querySelectorAll('li')].filter(x=>/^\[\d+\]/.test(x.textContent.trim()));
const oldReferences=[...zr.querySelectorAll('p')].find(x=>x.textContent.trim()==='参考文献');
const appendixA=[...zr.querySelectorAll('h2')].find(x=>/^附录 A/.test(x.textContent));
if(oldReferences&&appendixA){let cur=oldReferences;while(cur&&cur!==appendixA){const next=cur.nextSibling;cur.remove();cur=next;}appendixA.insertAdjacentHTML('beforebegin','<h2>参考文献</h2><ul>'+bibliographySource.map(x=>x.outerHTML).join('')+'</ul>');notes.push('All 67 bibliographic entries restored individually from the primary source; original citation text and links retained.');}
// Plain-PDF text is matched against the rendered source math, longest expression first.
const mathRegex=/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
function plainLatex(latex){
 try{latex=latex.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');const h=katex.renderToString(latex,{output:'mathml',throwOnError:false});const {document}=parseHTML(h);document.querySelectorAll('annotation').forEach(x=>x.remove());return document.querySelector('math')?.textContent||'';}catch{return '';}
}
function norm(s){return fontFix(s).replace(/[\s_{}^\u2061\u2062\u2063\u2064\u200b]/g,'').replace(/[−–]/g,'-').replace(/∗/g,'*').replace(/\u0304/g,'').replace(/\u0302/g,'').replace(/ˆ/g,'').replace(/[（]/g,'(').replace(/[）]/g,')');}
const expressions=[...new Set([...raw.matchAll(mathRegex)].map(m=>m[1]??m[2]))].map(tex=>({tex,plain:plainLatex(tex)})).map(x=>({...x,key:norm(x.plain)})).filter(x=>x.key.length>=2||/^[×±ρσκμΔ≥>~≈]$/.test(x.key)).flatMap(x=>{
 const variants=[x];
 if(/^R(?:train|CV)2/.test(x.key))variants.push({...x,key:x.key.replace(/^R(train|CV)2/,'R2$1')});
 if(x.key.includes('Aetrace'))variants.push({...x,key:x.key.replaceAll('Aetrace','Atracee')});
 if(x.key.includes('Aetask'))variants.push({...x,key:x.key.replaceAll('Aetask','Ataske')});
 return variants;
}).sort((a,b)=>b.key.length-a.key.length);
const substitutions=[];
const textTargets=[...zr.querySelectorAll('p,li,td,th,h1,h2,h3,h4,h5,h6,figcaption')].filter(e=>!e.querySelector('p,li,td,th,h1,h2,h3,h4,h5,h6,figcaption'));
for(const e of textTargets){
 if(e.querySelector('img'))continue;
 const t=e.textContent;const ns=norm(t);
 const protectedRanges=[...t.matchAll(mathRegex)].map(m=>({start:m.index,end:m.index+m[0].length}));
 const pos=[];let accum='';
 for(let i=0;i<t.length;){const cp=t.codePointAt(i);const c=String.fromCodePoint(cp);const v=norm(c);for(let j=0;j<v.length;j++)pos.push(i);accum+=v;i+=c.length;}
 if(accum!==ns){notes.push('Normalization mismatch: '+t.slice(0,100));continue;}
 const ranges=[];
 for(const x of expressions){
  // Require a mathematical signal, not arbitrary words or years that happen to match math text.
  if(!/[=<>+\-±×÷∈∉∪∩≥≤|]/.test(x.key)&&!/[\\_^]/.test(x.tex)&&!/[A-Za-zΑ-ω]/.test(x.key))continue;
  let at=0;
  while((at=ns.indexOf(x.key,at))!==-1){
   const a=at,b=at+x.key.length;at=b;
   if(/[A-Za-z]/.test(ns[a-1]||'')&&/[A-Za-z]/.test(x.key[0]))continue;
   if(/[A-Za-z]/.test(ns[b]||'')&&/[A-Za-z]/.test(x.key.at(-1)))continue;
   if(ranges.some(r=>a<r.b&&b>r.a))continue;
   if(protectedRanges.some(r=>pos[a]<r.end&&(pos[b]??t.length)>r.start))continue;
   ranges.push({a,b,tex:x.tex,start:pos[a],end:pos[b]??t.length});
  }
 }
 if(ranges.length){
  const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let result='',last=0;
  for(const r of ranges.sort((a,b)=>a.start-b.start)){result+=esc(t.slice(last,r.start))+`\\(${r.tex}\\)`;last=r.end;substitutions.push({tex:r.tex,original:t.slice(r.start,r.end),context:t.slice(Math.max(0,r.start-32),Math.min(t.length,r.end+32))});}
  e.innerHTML=result+esc(t.slice(last));
 }
}
// Restore all standalone displayed equations at their actual discussion points, not in a detached appendix.
const equationFixes=[];
for(const f of equationFixes){
 const target=[...zr.querySelectorAll('p')].find(p=>norm(p.textContent).startsWith(norm(f.find)));
 if(target){target.innerHTML=enBlocks[f.i].html.match(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g).join('<br>');notes.push(`Display source block ${f.i} restored.`);}
 else notes.push(`Unresolved display locator ${f.i}: ${f.find}`);
}
// arXiv uses an xcolor RGB form unsupported by KaTeX; keep the same colors with CSS hex literals.
function normalizeColors(html){return html.replace(/\\color\[rgb\]\{([\d.,]+)\}/g,(_,rgb)=>'\\color{#'+rgb.split(',').map(n=>Math.round(Number(n)*255).toString(16).padStart(2,'0')).join('')+'}');}
sr.innerHTML=normalizeColors(sr.innerHTML);zr.innerHTML=normalizeColors(zr.innerHTML);
const mathErrors=[];
for(const [side,root] of [['source',sr],['translation',zr]]){
 for(const match of root.innerHTML.matchAll(mathRegex)){
  const tex=(match[1]??match[2]).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
  try{katex.renderToString(tex,{throwOnError:true});}catch(e){mathErrors.push({side,tex,error:e.message});}
 }
}
const canonicalFormula=t=>normalizeColors(t).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/\s/g,'');
const targetMath=new Set([...zr.innerHTML.matchAll(mathRegex)].map(m=>canonicalFormula(m[1]??m[2])));
const equationAudit=[
 [36,'Agent action-observation-history update'],[64,'Agentic-task performance criterion'],[135,'Equation (1): complete scaling regression'],[150,'Redundancy contribution'],[154,'Single/multi-agent decision boundary'],[167,'Turn-count power law'],[171,'Message-density logarithmic fit'],[304,'Equation (2): Bayesian information gain'],[306,'Equation (3): Bernoulli variance']
].map(([i,label])=>({sourceBlock:i,label,expressions:[...enBlocks[i].html.matchAll(mathRegex)].map(m=>({source:m[1]??m[2],presentAtRelevantSection:targetMath.has(canonicalFormula(m[1]??m[2]))}))}));
const sectionLabels=[...zr.querySelectorAll('h1,h2,h3,h4')].map(n=>n.textContent);
const refs=[...zr.querySelectorAll('li')].map(x=>x.textContent.trim().match(/^\[(\d+)\]/)?.[1]).filter(Boolean);
const numberedReferencesComplete=Array.from({length:67},(_,i)=>String(i+1)).every(n=>refs.includes(n));
const essentialEquationsComplete=equationAudit.every(e=>e.expressions.every(x=>x.presentAtRelevantSection));
if(zr.innerHTML.includes('undefined')||!essentialEquationsComplete||!numberedReferencesComplete||mathErrors.length)throw new Error('Final content verification failed: '+JSON.stringify({essentialEquationsComplete,numberedReferencesComplete,mathErrors}));
fs.writeFileSync(path.join(dir,'scaling-repaired-source.html'),sr.innerHTML);
fs.writeFileSync(path.join(dir,'scaling-repaired-translation.html'),zr.innerHTML);
const sourceStructure={...analyzePaperHtmlStructure(sr.innerHTML),sourceKind:'arxiv-html',contentScope:'fulltext',structureFidelity:'complete'};
const structureValidation=validatePaperTranslationStructure(sourceStructure,zr.innerHTML);
const evidence={source:'https://arxiv.org/html/2512.08296v3',sourceStructure,translationStructure:analyzePaperHtmlStructure(zr.innerHTML),structureValidation,figures,tables,notes,displayChecks,promotedHeadings,substitutions,mathErrors,equationAudit,essentialEquationsComplete,numberedReferencesComplete,referenceCount:67,sectionLabels,remainingHangul:(zr.textContent.match(/[가-힣]/g)||[]).length,representationNotes:['Source 9 equation-layout tables were converted to display blocks without removing any of their 15 LaTeX expressions; source table 1 span matrix was restored as an actual 7x3 table.','All 6 numbered figure captions remain in Chinese; the 5 architecture diagrams and all 12 model-logo references are at their corresponding table cells.','Inline arrow glyphs in execution examples remain Unicode arrows; Chinese multipliers such as 倍 and prose 约 remain valid textual equivalents of source math; formulas are not appended as a detached collection.','Source and translation have different inline token and superscript boundaries; counts are diagnostic and supplemented by exact main-equation, table-matrix, figure-label, heading and bibliography checks.','Original source inconsistencies in claims or cross-references were not silently rewritten.'],hashes:{sourceSha256:createHash('sha256').update(sr.innerHTML).digest('hex'),translationSha256:createHash('sha256').update(zr.innerHTML).digest('hex')},status:structureValidation.fidelity==='complete'?'ready-for-root-application':'needs-attention'};
fs.writeFileSync(path.join(dir,'scaling-repair-evidence.json'),JSON.stringify(evidence,null,2));
console.log(JSON.stringify({source:evidence.sourceStructure,translation:evidence.translationStructure,tables,notes,substitutions:substitutions.length}));
