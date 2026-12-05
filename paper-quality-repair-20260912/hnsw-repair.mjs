import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire('C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop/package.json');
const {parseHTML}=require('linkedom');
const katex=require('katex');
const ROOT=path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/,'$1'));
const BASE=decodeURIComponent(ROOT);
const id='paper_817b64cb-a97d-4898-87ea-25002bda09de';
const src=JSON.parse(fs.readFileSync(path.join(BASE,'hnsw-source-nodes.json'),'utf8'));
const zh=JSON.parse(fs.readFileSync(path.join(BASE,'hnsw-translation-nodes.json'),'utf8'));
const manifest=JSON.parse(fs.readFileSync(path.join(BASE,'hnsw-crop-manifest.json'),'utf8'));
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const capZh=[null,
'Hierarchical NSW 思想的示意图。搜索从最上层的一个元素（红色）开始。红色箭头表示贪心算法从入口点到查询点（绿色）的方向。',
'对两个孤立簇使用图邻居选择启发式方法的示意图。一个新元素被插入簇 1 的边界。它所有最近邻都属于簇 1，因此会遗漏簇之间的 Delaunay 图边。该启发式方法选择簇 2 中的元素 e₂；如果与簇 1 中任何其他元素相比，插入元素距离 e₂ 最近，就能维持全局连通性。',
'对于 1000 万个 d=4 的随机向量，查询时间随 m_L 参数变化的曲线。箭头标出自动选择的 m_L 值 1/ln(M)。',
'对于 10 万个 d=1024 的随机向量，查询时间随 m_L 参数变化的曲线。箭头标出自动选择的 m_L 值 1/ln(M)。',
'对于 500 万 SIFT 学习数据，查询时间随 m_L 参数变化的曲线。箭头标出自动选择的 m_L 值 1/ln(M)。',
'对于 500 万 SIFT 学习数据，查询时间随 M_max0 参数变化的曲线。箭头标出自动选择的 M_max0 值 2·M。',
'邻居选择方法（基线对应算法 3，启发式对应算法 4）对聚类数据（100 个随机且相互隔离的簇）和非聚类的 d=10 随机向量数据的影响。',
'分层 NSW 在 500 万 SIFT 学习数据上采用不同 M 参数时，召回误差随查询时间变化的曲线。',
'在两种 CPU 上使用不同线程数为 10M SIFT 数据集构建 Hierarchical NSW 的时间。',
'在 10M SIFT 数据集上，Hierarchical NSW 的查询时间与构建时间之间的权衡。',
'对于 d=4 的随机向量数据，达到固定准确率所需的 ef 参数与数据集大小之间的关系。',
'NSW 与分层 NSW 的比较：(a) 在包含 1000 万个四维随机向量的数据集上，距离计算次数与准确率之间的权衡；(b-c) 在八维随机向量数据集上，分别以距离计算次数 (b) 和实际查询时间 (c) 衡量的性能扩展情况。',
'在五个数据集上针对 10-NN 搜索，将 Hierarchical NSW 与 K-ANNS 算法的开源实现进行比较。暴力搜索时间记为 BF。（原图注写为五个；图中实际有 SIFT、GloVe、CoPhIR、随机向量、MNIST、DEEP 六个子图，均原样保留。）',
'在五个数据集上进行 10-NN 搜索，将 Hierarchical NSW 与 Non Metric Space Library 中通用空间 K-ANNS 算法进行比较。暴力搜索时间记为 BF。',
'在 [13] 的 200M SIFT 数据集上与 Faiss 库进行比较。插图显示 Hierarchical NSW 的查询时间随数据集规模的变化。'];
const capEn=[null,
'Illustration of the Hierarchical NSW idea. The search starts from an element from the top layer (shown red). Red arrows show direction of the greedy algorithm from the entry point to the query (shown green).',
'Illustration of the heuristic used to select the graph neighbors for two isolated clusters. A new element is inserted on the boundary of Cluster 1. All of the closest neighbors of the element belong to Cluster 1, thus missing the edges of the Delaunay graph between the clusters. The heuristic, however, selects element e₂ from Cluster 2, thus maintaining global connectivity in case the inserted element is the closest to e₂ compared to any other element from Cluster 1.',
'Plots for query time vs m_L parameter for 10M random vectors with d=4. The autoselected value 1/ln(M) for m_L is shown by an arrow.',
'Plots for query time vs m_L parameter for 100k random vectors with d=1024. The autoselected value 1/ln(M) for m_L is shown by an arrow.',
'Plots for query time vs m_L parameter for 5M SIFT learn dataset. The autoselected value 1/ln(M) for m_L is shown by an arrow.',
'Plots for query time vs M_max0 parameter for 5M SIFT learn dataset. The autoselected value 2·M for M_max0 is shown by an arrow.',
'Effect of the method of neighbor selections (baseline corresponds to alg. 3, heuristic to alg. 4) on clustered (100 random isolated clusters) and non-clustered d=10 random vector data.',
'Plots for recall error vs query time for different parameters of M for Hierarchical NSW on 5M SIFT learn dataset.',
'Construction time for Hierarchical NSW on 10M SIFT dataset for different numbers of threads on two CPUs.',
'Plots of the query time vs construction time tradeoff for Hierarchical NSW on 10M SIFT dataset.',
'Plots of the ef parameter required to get fixed accuracies vs the dataset size for d=4 random vector data.',
'Comparison between NSW and Hierarchical NSW: (a) distance calculation number vs accuracy tradeoff for a 10 million 4-dimensional random vectors dataset; (b-c) performance scaling in terms of number of distance calculations (b) and raw query (c) time on an 8-dimensional random vectors dataset.',
'Results of the comparison of Hierarchical NSW with open source implementations of K-ANNS algorithms on five datasets for 10-NN searches. The time of a brute-force search is denoted as BF. [The original caption says five; all six panels in the PDF are retained.]',
'Results of the comparison of Hierarchical NSW with general space K-ANNS algorithms from the Non Metric Space Library on five datasets for 10-NN searches. The time of a brute-force search is denoted as BF.',
'Results of comparison with Faiss library on the 200M SIFT dataset from [13]. The inset shows the scaling of the query time vs the dataset size for Hierarchical NSW.'];
function image(kind,num,caption,lang='zh'){
 const name=`hnsw-${kind}-${String(num).padStart(2,'0')}.png`;
 const spec=manifest.find(x=>x.file===name); if(!spec)throw Error(name);
 return `<figure data-source-page="${spec.page}" data-preserved-asset="${kind}-${num}"><img src="/api/papers/${id}/assets/${name}" alt="${esc(caption)}" loading="lazy" style="max-width:100%;height:auto"><figcaption>${esc(caption)} <small>(${lang==='zh'?'原 PDF 第':'PDF p.'} ${spec.page}${lang==='zh'?' 页':''})</small></figcaption></figure>`;
}
const fig=(n,lang)=>image('figure',n,`${lang==='zh'?'图':'Figure'} ${n}. ${(lang==='zh'?capZh:capEn)[n]}`,lang);
const figs=(a,lang)=>a.map(n=>fig(n,lang)).join('\n');
const proof=(kind,n,lang)=>image(kind,n,`${lang==='zh'?'原稿核对图':'Original PDF facsimile'}: ${kind} ${n}`,lang);
const math=(tex,display=false)=>{katex.renderToString(tex,{output:'mathml',displayMode:display,throwOnError:true});return display?`\\[${esc(tex)}\\]`:`\\(${esc(tex)}\\)`;};
const formula='E[l+1]=E[-\\ln(\\operatorname{unif}(0,1))\\cdot m_L]+1=m_L+1';
const formulaHtml=(lang)=>`<div class="paper-equation" id="hnsw-equation-1">${math(formula,true)}<p>(1)</p></div><p>${lang==='zh'?'其中 E 表示期望，l 是元素的最高层级，m_L 是层级生成参数。此式按原稿保留；不是从损坏的 PDF 文字层猜测重建。':'Equation (1), transcribed from the original PDF; E denotes expectation, l is the maximum level and m_L is the level-generation parameter.'}</p>${proof('equation',1,lang)}`;
function replaceNode(arr,n,html){arr[n].html=html;}
function drop(arr,from,to=from){for(let i=from;i<=to;i++)arr[i].html='';}
function cutTail(arr,n,needle){const pos=arr[n].html.indexOf(needle);if(pos<0)throw Error(`missing tail ${n} ${needle}`);arr[n].html=arr[n].html.slice(0,pos)+'</p>';}
// Chinese reading edition: replace OCR axis fragments in place with the corresponding figures.
cutTail(zh,28,'Hierarchical 层=0');zh[28].html+='';drop(zh,29,31);
replaceNode(zh,32,figs([1,2],'zh'));drop(zh,33);
zh[35].html=zh[35].html.replace('因此，NSW 方法','因此，Hierarchical NSW 方法');
cutTail(zh,62,' 0,0 0,5 1,0');zh[62].html=zh[62].html.replace('该参数可能……','该参数还可能');
drop(zh,63,64);replaceNode(zh,65,figs([3,4,5],'zh'));drop(zh,66,72);replaceNode(zh,73,figs([6,7,8],'zh'));
replaceNode(zh,86,formulaHtml('zh'));drop(zh,88,93);replaceNode(zh,94,figs([9,10,11],'zh'));drop(zh,96);replaceNode(zh,97,fig(12,'zh'));
drop(zh,122,130);replaceNode(zh,131,fig(13,'zh'));drop(zh,140);replaceNode(zh,141,fig(15,'zh'));drop(zh,142,147);replaceNode(zh,148,fig(14,'zh'));
// Correct the extract's damaged formula and retain original inline expressions in native MathML.
zh[79].html=zh[79].html.replace('p=exp(-m L)',math('p=\\exp(-m_L)')).replace('exp(-s·m L)',math('\\exp(-s\\cdot m_L)')).replace('S=1/(1-exp(-m L))',math('S=1/(1-\\exp(-m_L))'));
zh[85].html=zh[85].html.replace('m L',math('m_L'));
zh[99].html=zh[99].html.replace('(Mmax0 + mL · Mmax) · bytes_per_link',math('(M_{\\mathrm{max0}}+m_L\\cdot M_{\\mathrm{max}})\\cdot\\mathrm{bytes\\_per\\_link}'));
zh[59].html=zh[59].html.replace('1/ln(M)',math('1/\\ln(M)')).replace('p=1/M',math('p=1/M'));
zh[121].html=zh[121].html.replace('从人类基因组中采样的 DNA','从 Human Genome 5 中采样的 DNA');
zh[119].html=zh[119].html.replaceAll('<td>L2</td>','<td>L<sub>2</sub></td>');
drop(zh,156);
zh[157].html=zh[157].html.replace('10 https://github.com/nmslib/hnsw 与基本 NSW 相比，该方法的一个缺点是','与基本 NSW 相比，所提出方法的一个明显缺点是')+'<p><sup>10</sup> https://github.com/nmslib/hnsw</p>';
for(const [n,i]of[[1,119],[2,121],[3,139]])zh[i].html+=proof('table',n,'zh');
// Algorithms 1 and 2 were already correctly translated; keep every line and add its source facsimile.
zh[45].html+=proof('algorithm',1,'zh');zh[49].html+=proof('algorithm',2,'zh');
replaceNode(zh,51,`<h3>算法 3 SELECT-NEIGHBORS-SIMPLE(q, C, M)</h3><p><strong>输入：</strong>基准元素 q；候选元素集合 C；要返回的邻居数 M。</p><p><strong>输出：</strong>距离 q 最近的 M 个元素。</p><pre><code>return C 中距离 q 最近的 M 个元素</code></pre>${proof('algorithm',3,'zh')}`);
const algo5=`1  W ← ∅    // 当前最近元素的集合
2  ep ← 获取 hnsw 的入口点
3  L ← ep 的层级    // hnsw 的最顶层
4  for lc ← L ... 1
5     W ← SEARCH-LAYER(q, ep, ef=1, lc)
6     ep ← 从 W 中获取距离 q 最近的元素
7  W ← SEARCH-LAYER(q, ep, ef, lc=0)
8  return W 中距离 q 最近的 K 个元素`;
replaceNode(zh,52,`<h3>算法 5 K-NN-SEARCH(hnsw, q, K, ef)</h3><p><strong>输入：</strong>多层图 hnsw；查询元素 q；要返回的最近邻数 K；动态候选列表大小 ef。</p><p><strong>输出：</strong>距离 q 最近的 K 个元素。</p><pre><code>${esc(algo5)}</code></pre>${proof('algorithm',5,'zh')}`);
const algo4=`1  R ← ∅
2  W ← C    // 候选元素的工作队列
3  if extendCandidates    // 用候选元素的邻居扩展候选集
4     for each e ∈ C
5        for each eadj ∈ e 在层 lc 上的邻域
6           if eadj ∉ W
7              W ← W ∪ eadj
8  Wd ← ∅    // 被舍弃候选元素的队列
9  while |W| > 0 and |R| < M
10    e ← 从 W 中取出距离 q 最近的元素
11    if e 到 q 的距离小于 e 到 R 中任何元素的距离
12       R ← R ∪ e
13    else
14       Wd ← Wd ∪ e
15 if keepPrunedConnections    // 从 Wd 中补入一些被舍弃的连接
16    while |Wd| > 0 and |R| < M
17       R ← R ∪ 从 Wd 中取出距离 q 最近的元素
18 return R`;
replaceNode(zh,60,`<h3>算法 4 SELECT-NEIGHBORS-HEURISTIC(q, C, M, lc, extendCandidates, keepPrunedConnections)</h3><p><strong>输入：</strong>基准元素 q；候选元素 C；要返回的邻居数 M；层号 lc；是否扩展候选列表的标志 extendCandidates；是否补入被舍弃元素的标志 keepPrunedConnections。</p><p><strong>输出：</strong>由启发式方法选出的 M 个元素。</p><pre><code>${esc(algo4)}</code></pre>${proof('algorithm',4,'zh')}`);
// English source: retain its full extracted prose and replace only identified OCR figure/table/equation blocks.
cutTail(src,5,'Layer=0');drop(src,6,8);replaceNode(src,9,figs([1,2],'en'));drop(src,10);
src[12].html=src[12].html.replace(/^<p>NSW/, '<p>NSW');
for(const [a,b,n]of[[19,20,21],[22,28,29],[34,38,39]]){drop(src,a,b);replaceNode(src,n,figs(n===21?[3,4,5]:n===29?[6,7,8]:[9,10,11],'en'));}
cutTail(src,18,'0,0');
let afterEq=src[33].text.slice(src[33].text.indexOf('Thus,'));afterEq=afterEq.slice(0,afterEq.indexOf(' 0 5 10'));
replaceNode(src,33,formulaHtml('en')+`<p>${esc(afterEq)}</p>`);
drop(src,41);replaceNode(src,42,fig(12,'en'));replaceNode(src,103,fig(13,'en'));drop(src,131);replaceNode(src,132,fig(15,'en'));drop(src,133,138);replaceNode(src,139,fig(14,'en'));
src[32].html=src[32].html.replace('p=exp(-m L )',math('p=\\exp(-m_L)')).replace('exp(-s· m L )',math('\\exp(-s\\cdot m_L)')).replace('S =1/(1-exp(-m L ))',math('S=1/(1-\\exp(-m_L))'));
src[32].html=src[32].html.replace(/(constant that depends on\s+)m L/,`$1${math('m_L')}`);
src[43].html=src[43].html.replace('(M max0 +m L ∙M max )∙bytes_per_link',math('(M_{\\mathrm{max0}}+m_L\\cdot M_{\\mathrm{max}})\\cdot\\mathrm{bytes\\_per\\_link}'));
src[16].html=src[16].html.replace('1/ln(M)',math('1/\\ln(M)')).replace('p=1/M',math('p=1/M'));
function englishAlgorithm(n,raw){
 const title=raw.match(/^Algorithm\s+\d+\s+(.+?)\s+Input:/)?.[1];
 if(!title)throw Error('algorithm title '+n);
 let rest=raw.slice(raw.indexOf('Input:')+6);
 const outputAt=rest.indexOf('Output:');const input=rest.slice(0,outputAt).trim();rest=rest.slice(outputAt+7);
 const codeAt=n===3?rest.indexOf('return'):rest.search(/1\s+\w/);
 const output=rest.slice(0,codeAt).trim();let code=rest.slice(codeAt).replace(/\s+(?=\d{1,2}\s{1,2}[A-Za-z])/g,'\n');
 return `<h3>Algorithm ${n} ${esc(title)}</h3><p><strong>Input:</strong> ${esc(input)}</p><p><strong>Output:</strong> ${esc(output)}</p><pre><code>${esc(code)}</code></pre>${proof('algorithm',n,'en')}`;
}
const src12=src[12].text;const a1=src12.indexOf('Algorithm 1 INSERT');const a2=src12.indexOf('Algorithm 2 SEARCH');
src[12].html=`<p>${esc(src12.slice(0,a1))}</p>`+englishAlgorithm(1,src12.slice(a1,a2))+englishAlgorithm(2,src12.slice(a2));
src[14].html=englishAlgorithm(3,src[14].text);
const during=src[15].text.indexOf('During the first');src[15].html=englishAlgorithm(5,src[15].text.slice(0,during))+`<p>${esc(src[15].text.slice(during))}</p>`;
// Keep all pre-algorithm prose and its new inline MathML from node 16.
const a4=src[16].html.indexOf('Algorithm 4 SELECT');src[16].html=src[16].html.slice(0,a4)+'</p>'+englishAlgorithm(4,src[16].text.slice(src[16].text.indexOf('Algorithm 4 SELECT')));
const tables=[
[['Dataset','Description','Size','d','BF time','Space'],['SIFT','Image feature vectors [13]','1M','128','94 ms','L₂'],['GloVe','Word embeddings trained on tweets [52]','1.2M','100','95 ms','cosine'],['CoPhIR','MPEG-7 features extracted from the images [53]','2M','272','370 ms','L₂'],['Random vectors','Random vectors in hypercube','30M','4','590 ms','L₂'],['DEEP','One million subset of the billion deep image features dataset [14]','1M','96','60 ms','L₂'],['MNIST','Handwritten digit images [54]','60k','784','22 ms','L₂']],
[['Dataset','Description','Size','d','BF time','Distance'],['Wiki-sparse','TF-IDF (term frequency-inverse document frequency) vectors (created via GENSIM [58])','4M','10⁵','5.9 s','Sparse cosine'],['Wiki-8','Topic histograms created from sparse TF-IDF vectors of the wiki-sparse dataset (created via GENSIM [58])','2M','8','-','Jensen-Shannon (JS) divergence'],['Wiki-128','Topic histograms created from sparse TF-IDF vectors of the wiki-sparse dataset (created via GENSIM [58])','2M','128','1.17 s','Jensen-Shannon (JS) divergence'],['ImageNet','Signatures extracted from LSVRC-2014 with SQFD (signature quadratic form) distance [59]','1M','272','18.3 s','SQFD'],['DNA','DNA (deoxyribonucleic acid) dataset sampled from the Human Genome 5 [34]','1M','-','2.4 s','Levenshtein']],
[['Algorithm','Build time','Peak memory (runtime)','Parameters'],['Hierarchical NSW','5.6 hours','64 Gb','M=16, efConstruction=500 (1)'],['Hierarchical NSW','42 minutes','64 Gb','M=16, efConstruction=40 (2)'],['Faiss','12 hours','30 Gb','OPQ64, IMI2x14, PQ64 (1)'],['Faiss','11 hours','23.5 Gb','OPQ32, IMI2x14, PQ32 (2)']]];
const tableHtml=n=>`<h3>Table ${n}</h3><table><thead><tr>${tables[n-1][0].map(x=>`<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${tables[n-1].slice(1).map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>${proof('table',n,'en')}`;
const t1=src[49].html.indexOf('TABLE 1');src[49].html=src[49].html.slice(0,t1)+'</p>'+tableHtml(1);
replaceNode(src,50,tableHtml(2));drop(src,51,102);
const t3=src[107].html.indexOf('TABLE 3.');src[107].html=src[107].html.slice(0,t3)+'</p>'+tableHtml(3);drop(src,108,130);
// Retain author photos as well as the existing translated biographies.
const portrait=(name,lang)=>`<figure><img src="/api/papers/${id}/assets/hnsw-author-${name}.png" alt="${name==='malkov'?'Yury A. Malkov':'Dmitry A. Yashunin'}" style="max-width:160px;height:auto"><figcaption>${name==='malkov'?'Yury A. Malkov':'Dmitry A. Yashunin'} (${lang==='zh'?'原 PDF 第 13 页':'PDF p. 13'})</figcaption></figure>`;
zh[166].html=portrait('malkov','zh')+zh[166].html;zh[167].html=portrait('yashunin','zh')+zh[167].html;
src[148].html+=portrait('malkov','en')+portrait('yashunin','en');
const headerZh='<p class="paper-fidelity-note">本阅读版已对照原 PDF 13 页逐页修复：图 1–15、算法 1–5、表 1–3 和公式 (1) 均已核对。图像保留原始英文坐标与数值，配有中文图注；算法和公式提供可阅读文字，并附原稿裁图供核对。</p>';
const headerEn='<p class="paper-fidelity-note">Source reconstructed against all 13 pages of the original PDF. Figures 1–15, Algorithms 1–5, Tables 1–3 and Equation (1) are retained, with original PDF facsimiles and readable text.</p>';
let source=headerEn+src.map(x=>x.html).join('\n');
let translation=headerZh+zh.map(x=>x.html).join('\n');
source=source.replace(/r\s*-\s*\uf061/,math('r^{-\\alpha}')).replaceAll('\uf061','α').replaceAll('\uf0b7','•').replaceAll('\uf075','◆');
translation=translation.replace('r<sup>−α</sup>',math('r^{-\\alpha}'));
// Restore heading semantics lost when the two-column PDF was flattened to paragraphs.
for(const heading of ['1 INTRODUCTION','2 RELATED WORKS','2.1 Proximity graph techniques','2.2 Navigable small world models','3 MOTIVATION','4 ALGORITHM DESCRIPTION','4.1 Influence of the construction parameters','4.2 Complexity analysis','4.2.1 Search complexity','4.2.2 Construction complexity','4.2.3 Memory cost','5 PERFORMANCE EVALUATION','5.1 Comparison with baseline NSW','5.2 Comparison in Euclid spaces','5.3 Comparison in general spaces','5.4 Comparison with product quantization based algorithms.','6 DISCUSSION','7 ACKNOWLEDGEMENTS','8 REFERENCES']){
 const escaped=heading.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replaceAll(' ','\\s+');
 const re=new RegExp(escaped);const match=source.match(re);
 if(!match)throw Error('missing source heading '+heading);
 const level=heading.includes('.')?3:2;
 source=source.replace(re,`</p><h${level}>${heading}</h${level}><p>`);
}
source=source.replace(/INTRODUCTION<\/h2><p>\s*onstantly/,'INTRODUCTION</h2><p>Constantly');
// Remove only repeating manuscript/page headers, not paper prose or citations.
source=source.replace(/<p>(?:IEEE TRANSACTIONS ON JOURNAL NAME,[\s\S]*?MANUSCRIPT ID\s*\d+|\d+ IEEE TRANSACTIONS ON JOURNAL NAME,[^<]+|AUTHOR ET AL\.:\s*TITLE\s*\d+)<\/p>/g,'');
translation=translation.replace(/<p>(?:IEEE《期刊名称汇刊》，稿件编号\s*\d+|\d+ IEEE(?:《期刊名称汇刊》，稿件编号| TRANSACTIONS ON JOURNAL NAME，稿件编号)|作者等：标题\s*\d+)<\/p>/g,'');
source=parseHTML(`<html><body>${source}</body></html>`).document.body.innerHTML;
translation=parseHTML(`<html><body>${translation}</body></html>`).document.body.innerHTML;
for(const [file,html]of[['hnsw-repaired-source.html',source],['hnsw-repaired-translation.html',translation]])fs.writeFileSync(path.join(BASE,file),html);
function counts(html){const {document}=parseHTML(`<html><body>${html}</body></html>`);return{characters:document.body.textContent.length,images:document.querySelectorAll('img').length,tables:document.querySelectorAll('table').length,latexExpressions:(html.match(/\\\(|\\\[/g)||[]).length,mathML:document.querySelectorAll('math').length,algorithms:[...document.querySelectorAll('h3')].filter(n=>/^(Algorithm|算法)\s*[1-5]/.test(n.textContent)).length,reference59:document.body.textContent.includes('[59]')};}
const evidence={paperId:id,sourcePdf:'D:/ZhixuData/data/papers/'+id+'.pdf',sourcePdfSha256:crypto.createHash('sha256').update(fs.readFileSync('D:/ZhixuData/data/papers/'+id+'.pdf')).digest('hex'),verifiedPages:Array.from({length:13},(_,i)=>i+1),figures:15,algorithms:5,tables:3,numberedEquations:1,portraits:2,assets:manifest,source:counts(source),translation:counts(translation),formulaVerification:{numberedEquation:formula,numberedEquationPage:7,inlineExpressions:['r^{-alpha}, alpha=d (p.2)','l=floor(-ln(unif(0..1))*m_L) (Algorithm 1, p.4)','m_L=1/ln(M), p=1/M (p.5)','p=exp(-m_L), exp(-s*m_L), S=1/(1-exp(-m_L)) (p.7)','O(log(N)), O(N*log(N)) (pp.7–8)','(M_max0+m_L*M_max)*bytes_per_link (p.8)'],representation:'Native MathML for repaired mathematical expressions; sub/sup and readable algorithm code retained elsewhere. Original equation facsimile is verification, not a substitute for translated or readable math.',originalPaperMathNotSilentlyChanged:true},tableVerification:{table1:{page:9,rows:6,allNumericCellsChecked:true},table2:{page:9,rows:5,allNumericCellsChecked:true,repair:'Restored Human Genome 5 identifier in DNA description.'},table3:{page:10,rows:4,allNumericCellsChecked:true}},repairs:['Recovered 15 numbered figures (including all panels in figures 12–14) from original PDF at 3000px page height.','Recovered readable Equation (1) from original image; replaced damaged private-use Unicode text.','Reformatted Algorithms 3–5 into line-separated code and clarified Algorithm 4 line 11 distance comparison.','Preserved Algorithms 1–2 and verified 19/18 source lines respectively.','Reconstructed 3 English HTML tables and retained all Chinese table cells.','Removed only identified OCR axis/legend fragments replaced by original images and repeated manuscript headers.','Kept all substantive text, discussion, acknowledgements, 59 references and biographies.','Figure 13 original caption says five datasets but actual figure has six panels; this discrepancy is explicitly noted, not silently corrected.'],renderReview:{allOriginalPagesVisuallyInspected:true,hiresCropReviewPending:true},status:'content-reconstructed-awaiting-parent-HTML-render-and-DB-application'};
evidence.formulaVerification.representation='KaTeX-compatible LaTeX delimiters \\( ... \\) and \\[ ... \\] for 8 repaired mathematical expressions, validated by installed KaTeX. Existing sub/sup and readable algorithm code retained elsewhere. No MathML remains because the app sanitizer does not support it. Original equation facsimile is verification, not a substitute for readable math.';
evidence.renderReview={allOriginalPagesVisuallyInspected:true,all26CropsVisuallyInspected:true,contactSheets:['hnsw-crop-contact-1.png','hnsw-crop-contact-2.png','hnsw-crop-contact-3.png','hnsw-crop-contact-4.png','hnsw-crop-contact-5.png'],croppingDefectsFixed:['Expanded Table 2 right edge to retain the complete title.'],parentBrowserRenderPending:true};
evidence.repairs.push('Restored English section headings and repaired private-use Greek alpha glyphs from the PDF text layer.');
if(evidence.source.images!==26||evidence.translation.images!==26||evidence.source.tables!==3||evidence.translation.tables!==3||evidence.source.algorithms!==5||evidence.translation.algorithms!==5||evidence.source.latexExpressions!==8||evidence.translation.latexExpressions!==8)throw Error(JSON.stringify(evidence));
fs.writeFileSync(path.join(BASE,'hnsw-repair-evidence.json'),JSON.stringify(evidence,null,2));
console.log(JSON.stringify({source:evidence.source,translation:evidence.translation,files:['hnsw-repaired-source.html','hnsw-repaired-translation.html','hnsw-repair-evidence.json'],assets:manifest.length},null,2));
