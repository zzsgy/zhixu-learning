import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const root=path.dirname(fileURLToPath(import.meta.url));
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const id='candidate_22b41b7a-d847-409d-be2a-544598fc63a2';
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const parse=h=>parseHTML('<main>'+h+'</main>').document.querySelector('main');
const source=parse(read('2312.00752v2-source.html'));
const old=parse(read(id+'/source.html'));
const zh=parse(read(id+'/translation.html'));
const raw=parse(read('2312.00752v2-raw.html'));
const doc=zh.ownerDocument;
const clean=t=>t.replace(/\s+/g,' ').trim();
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const maths=e=>[...e.textContent.matchAll(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)].map(m=>m[0]);
const count=a=>a.reduce((m,s)=>(m[s]=(m[s]||0)+1,m),{});
const getFigures=main=>new Map([...main.querySelectorAll('figcaption')].map(c=>{const m=clean(c.textContent).match(/^(Figure|Table|Algorithm)\s+(\d+)/);return m?[m[1]+' '+m[2],c.closest('figure')]:null;}).filter(Boolean));
const oldFigures=getFigures(old),figures=getFigures(source);
if(figures.size!==27)throw Error('Expected 18 figures, 7 tables, 2 algorithms');
// Restore semantically meaningful best/second-best markings lost by the old sanitizer.
const formattingRestored={boldCells:0,underlinedCells:0};
const rawTables=[...raw.querySelectorAll('table')],sourceTables=[...source.querySelectorAll('table')];
if(rawTables.length!==sourceTables.length)throw Error('Raw/clean table inventory mismatch');
for(let ti=0;ti<rawTables.length;ti++){
 const cells=t=>[...t.querySelectorAll('td,th')].filter(c=>c.closest('table')===t);
 const a=cells(rawTables[ti]),b=cells(sourceTables[ti]);
 if(a.length!==b.length)throw Error('Raw/clean table cell layout mismatch '+ti);
 for(let ci=0;ci<a.length;ci++){
  if(a[ci].querySelector('.ltx_font_bold')){b[ci].innerHTML='<strong>'+b[ci].innerHTML+'</strong>';formattingRestored.boldCells++;}
  if(a[ci].querySelector('.ltx_underline')){b[ci].innerHTML='<u>'+b[ci].innerHTML+'</u>';formattingRestored.underlinedCells++;}
 }
}
for(const f of [...source.querySelectorAll('figure')]){
 if(![...f.children].some(e=>e.tagName==='FIGCAPTION')){
  const div=source.ownerDocument.createElement('div');div.innerHTML=f.innerHTML;f.replaceWith(div);
 }
}
// Keep one semantic author record: the old extractor omitted Albert Gu and duplicated footnote placeholders.
const authorsEn='<h1>Mamba: Linear-Time Sequence Modeling with Selective State Spaces</h1><p>Albert Gu<sup>†</sup> and Tri Dao<sup>†</sup></p><p><sup>†</sup> Alphabetical by first name.</p><p>Machine Learning Department, Carnegie Mellon University; Department of Computer Science, Princeton University.</p><p>agu@cs.cmu.edu; tri@tridao.me</p>';
const abstract=source.querySelector('h1').nextElementSibling.nextElementSibling;
for(const node of [...source.childNodes]){if(node===abstract)break;node.remove();}
source.insertAdjacentHTML('afterbegin',authorsEn);
zh.querySelector('p').outerHTML='<h1>Mamba：采用选择性状态空间的线性时间序列建模</h1><p>Albert Gu<sup>†</sup>、Tri Dao<sup>†</sup></p><p><sup>†</sup> 作者按名字的字母顺序排列。</p><p>所属机构：卡内基梅隆大学机器学习系；普林斯顿大学计算机科学系。</p><p>联系方式：agu@cs.cmu.edu；tri@tridao.me</p>';
const replacements=[['超过 100 万个词元','\\(&gt;\\)1M 个词元（超过 100 万个词元）'],['长度小于 100K 的序列','长度为 \\(&lt;100K\\) 的序列']];
for(const [before,after] of replacements){if(!zh.innerHTML.includes(before))throw Error('Missing formula context '+before);zh.innerHTML=zh.innerHTML.replace(before,after);}
const dict={
 'Model':'模型','Token.':'分词器','Average':'平均值','Arch.':'架构','Layer':'层','Acc.':'准确率','No gate':'无门控',
 'Params':'参数量','Params (M)':'参数量（M）','Perplexity':'困惑度','ppl':'困惑度','acc':'准确率',
 'Outer':'外层','Center':'中心层','SSM Layer':'SSM 层','S4 (complex)':'S4（复数）','S4 (real)':'S4（实数）',
 'Initialization':'初始化','Field':'数域','Complex':'复数','Real':'实数','State dimension':'状态维度',
 'Training steps':'训练步数','Learning Rate':'学习率','Batch Size':'批大小','Tokens':'词元数',
 'Test Accuracy (%) at Sequence Length':'不同序列长度下的测试准确率（%）',
 'Accuracy (%) at Sequence Length':'不同序列长度下的准确率（%）',
 'Sequence length':'序列长度','Batch size':'批大小','Tokens / batch':'每批词元数',
 'Transformer (w/ FlashAttention-2)':'Transformer（使用 FlashAttention-2）',
 'Blocks':'块数','Model Dimension':'模型维度','Params (Approx.)':'参数量（约）',
 'Train':'训练集','Test':'测试集',
 'Most of the parameters are in learnable positional encodings.':'大部分参数用于可学习的位置编码。',
};
function translateTableText(el){
 const walk=node=>{for(const child of [...node.childNodes]){
  if(child.nodeType===3){let text=child.textContent;const key=clean(text);
   if(dict[key])text=text.replace(key,dict[key]);
   else text=text.replace(/Selective /g,'选择性 ').replace(/Size of (.*?) proj\./g,'$1 投影的维度').replace(/State dimension /g,'状态维度 ').replace(/\bppl\b/g,'困惑度').replace(/\bacc\b/g,'准确率').replace(/0\.5M tokens/g,'0.5M 词元');
   child.textContent=text;
  }else walk(child);
 }};walk(el);
}
// Remove only the old six figure-associated data tables, leaving all equation tables untouched.
const oldTables=[...old.querySelectorAll('table')],zhTables=[...zh.querySelectorAll('table')];
if(oldTables.length!==15||zhTables.length!==15)throw Error('Unexpected old table inventory');
const removedOldTables=[];
for(const [key,f] of oldFigures){for(const t of f.querySelectorAll('table')){const index=oldTables.indexOf(t);if(index<0)throw Error('No table index');removedOldTables.push({key,index});zhTables[index].remove();}}
const evidence=[];
for(const [key,f0] of getFigures(source)){
 if(key.startsWith('Algorithm'))continue;
 const [kind,number]=key.split(' ');const label=kind==='Figure'?'图':'表';
 const candidates=[...zh.querySelectorAll('p')].filter(e=>new RegExp('^'+label+'\\s*'+number+'[：:]').test(clean(e.textContent)));
 if(candidates.length!==1)throw Error(`Caption ${key}: ${candidates.length}`);
 const caption=candidates[0];const f=f0.cloneNode(true);
 const cap=f.querySelector('figcaption');cap.innerHTML=caption.innerHTML;
 translateTableText(f);
 for(const img of f.querySelectorAll('img')){
  if(img.closest('figure')!==f)throw Error('Nested image association '+key);
  img.setAttribute('alt',`${label} ${number} - ${new URL(img.getAttribute('src')).pathname.split('/').pop()}`);
  img.setAttribute('loading','lazy');
 }
 f.setAttribute('data-paper-figure',key);
 caption.replaceWith(f);
 evidence.push({key,imageUrls:[...f.querySelectorAll('img')].map(e=>e.getAttribute('src')),tables:f.querySelectorAll('table').length,rows:[...f.querySelectorAll('table')].map(t=>t.querySelectorAll('tr').length),captionPreserved:true});
}
const unnumbered=[...source.querySelectorAll('table')].find(t=>!t.closest('figure')&&/Blocks/.test(t.textContent));
if(!unnumbered)throw Error('Missing unnumbered model-size table');
const sizeContext=[...zh.querySelectorAll('p')].find(p=>/我们使用以下模型规模|我们使用下列模型规模|我们采用以下模型规模/.test(p.textContent));
if(!sizeContext)throw Error('Missing translated model-size-table context');
const sizeTable=unnumbered.cloneNode(true);translateTableText(sizeTable);sizeTable.setAttribute('data-paper-table','DNA model sizes');sizeContext.after(sizeTable);
// Preserve the original algorithm's full Chinese step text and grouping.
for(const n of [1,2]){
 const cap=[...zh.querySelectorAll('p')].find(p=>new RegExp(`^算法 ${n} SSM`).test(clean(p.textContent)));
 if(!cap)throw Error('Missing algorithm '+n);
 const f=doc.createElement('figure');f.setAttribute('data-paper-figure','Algorithm '+n);
 const c=doc.createElement('figcaption');c.innerHTML=cap.innerHTML;f.append(c);
 let next=cap.nextElementSibling,steps=0;
 while(next&&/^\d+[：:]/.test(clean(next.textContent))){const after=next.nextElementSibling;f.append(next);steps++;next=after;}
 if(steps!==9)throw Error(`Algorithm ${n} has ${steps} steps, expected 9`);
 cap.replaceWith(f);evidence.push({key:'Algorithm '+n,steps,originalChinesePreserved:true});
}
// Published arXiv v2 has an incomplete caption in both HTML and the PDF, not an import failure.
const noteZh='<p data-paper-source-note="mamba-figure17">原文核验注：本图对应原 PDF 第 31 页的图 9。该版本的原始图注本身在“（左）Instead of（右）Instead of”处不完整，以上保留原文，不补写作者未提供的文字。按图例核对，左图比较 Mamba、Mamba-MLP 与 Mamba-MHA；右图比较 Hyena、Hyena+、H3+ 与 H3++。HTML 与 PDF 使用不同的图表编号，本文沿用 HTML 编号以保持交叉引用一致。</p>';
zh.querySelector('[data-paper-figure="Figure 17"]').insertAdjacentHTML('beforeend',noteZh);
getFigures(source).get('Figure 17').insertAdjacentHTML('beforeend','<p data-paper-source-note="mamba-figure17">Source verification note: this is Figure 9 on page 31 of the original PDF. The published v2 caption is incomplete in both PDF and HTML. Left legend: Mamba, Mamba-MLP, Mamba-MHA. Right legend: Hyena, Hyena+, H3+, H3++. HTML figure and table numbering is retained throughout.</p>');
// Remove verbose original alt text: it repeated caption formula strings and distorted integrity counts.
for(const [key,f] of getFigures(source)){for(const img of f.querySelectorAll('img'))img.setAttribute('alt',`${key} - ${new URL(img.getAttribute('src')).pathname.split('/').pop()}`);}
const sourceMath=count(maths(source)),zhMath=count(maths(zh));
const mathDiff=Object.keys({...sourceMath,...zhMath}).filter(k=>sourceMath[k]!==zhMath[k]).map(k=>({formula:k,source:sourceMath[k]||0,translation:zhMath[k]||0}));
const expectedHeadings=[...old.querySelectorAll('h2,h3,h4,h5,h6')].map(h=>clean(h.textContent).match(/^(?:Appendix )?([A-E](?:\.\d+)*|\d+(?:\.\d+)*)\b/)?.[1]).filter(Boolean);
const translatedHeadings=[...zh.querySelectorAll('h2,h3,h4,h5,h6')].map(h=>clean(h.textContent).match(/^(?:附录 )?([A-E](?:\.\d+)*|\d+(?:\.\d+)*)\b/)?.[1]).filter(Boolean);
const missingHeadings=expectedHeadings.filter(h=>!translatedHeadings.includes(h));
const beforeZh=parse(read(id+'/translation.html'));
const bodyParagraphs=[...beforeZh.querySelectorAll('p')].filter(p=>!p.closest('table')).map(p=>clean(p.textContent)).filter(Boolean);
const afterText=clean(zh.textContent);
const changedOldParagraphs=bodyParagraphs.filter(t=>!afterText.includes(t));
const unexpectedParagraphChanges=changedOldParagraphs.filter(t=>!/^Tri Dao/.test(t)&&!t.includes('长度小于 100K 的序列')&&!t.includes('超过 100 万个词元'));
if(unexpectedParagraphChanges.length)throw Error('Original Chinese paragraphs removed: '+JSON.stringify(unexpectedParagraphChanges));
const numericalTableEvidence=[];
const sTables=[...source.querySelectorAll('table')],zTables=[...zh.querySelectorAll('table')];
for(const item of evidence.filter(e=>!e.key.startsWith('Algorithm'))){
 const f=getFigures(source).get(item.key),z=zh.querySelector(`[data-paper-figure="${item.key}"]`);
 const values=t=>[...t.querySelectorAll('td,th')].filter(c=>!c.querySelector('td,th')).map(c=>clean(c.textContent).match(/\d+(?:\.\d+)?|[✓✗]/g)||[]);
 const a=[...f.querySelectorAll('table')].map(values),b=[...z.querySelectorAll('table')].map(values);
 numericalTableEvidence.push({key:item.key,equal:JSON.stringify(a)===JSON.stringify(b),sourceCellNumericalTokenHash:sha(JSON.stringify(a)),translationCellNumericalTokenHash:sha(JSON.stringify(b))});
}
const result={paperId:id,sourceUrl:'https://arxiv.org/html/2312.00752v2',pdf:'D:/ZhixuData/data/papers/'+id+'.pdf',numbering:'Retained arXiv HTML numbering: Figures 1-18, Tables 1-7, Algorithms 1-2. PDF uses different float numbering.',
 old:{images:old.querySelectorAll('img').length,tables:oldTables.length,formulaTokens:maths(old).length,translationFormulaTokens:maths(parse(read(id+'/translation.html'))).length},
 repaired:{images:source.querySelectorAll('img').length,translationImages:zh.querySelectorAll('img').length,tables:sTables.length,translationTables:zTables.length,formulaTokens:maths(source).length,translationFormulaTokens:maths(zh).length,mathDiff,missingHeadings},
 figures:evidence,numericalTableEvidence,removedOldTables,formattingRestored,
 originalChinesePreservation:{checkedNonTableParagraphs:bodyParagraphs.length,verbatimRetained:bodyParagraphs.length-changedOldParagraphs.length,intentionallyChanged:changedOldParagraphs.map(t=>({prefix:t.slice(0,100),reason:t.startsWith('Tri Dao')?'Repair missing author and malformed footnote':'Restore original inline mathematical inequality'})),unexpectedChanges:unexpectedParagraphChanges},
 sourcePdfVisualVerification:{pages:[15,16,17,30,31,32,34,36],checks:['Missing table values and column headings agree with the rendered source PDF','Best and second-best result emphasis restored from raw HTML classes and checked against PDF page 15','DNA model-size table is present in PDF page 32','Figure 17 incomplete caption exists in original PDF page 31','All 8 length-scaling rows and all 6 memory-benchmark rows restored']},
 restored:['16 SVG images at their exact owning figure captions','Figure 11/14/15/16 numerical tables','Tables 2 (two panels), 4, 6, 7','Table 3 nested footnote','Unnumbered DNA model-size table in E.3.2','Albert Gu author name and shared author-order footnote','Two inline formula markers: > and <100K'],
 sourceLimitations:[{item:'Figure 17 caption',status:'Published-source defect, not hidden',verifiedBy:'Original PDF page 31 rendered and visually inspected; Figure 9 caption contains same unfinished words.',readerNoteAdded:true}],
 noThirdPartyTranslation:true,formalDatabaseModified:false};
fs.writeFileSync(path.join(root,'mamba-repaired-source.html'),source.innerHTML);
fs.writeFileSync(path.join(root,'mamba-repaired-translation.html'),zh.innerHTML);
fs.writeFileSync(path.join(root,'mamba-repair-evidence.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result.repaired,null,2));
if(mathDiff.length||missingHeadings.length||numericalTableEvidence.some(e=>!e.equal))throw Error('Integrity check failed: see evidence');
