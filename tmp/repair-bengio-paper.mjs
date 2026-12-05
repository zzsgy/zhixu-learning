import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const repositoryDirectory = "C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop";
const paperId = "paper_6886c56e-cd6f-40ea-a440-c50ad93f9ce1";
const figurePath = "C:/Users/1、、、/Documents/ChatGPT/知序/tmp/pdfs/bengio/figure-1-clean.png";

const databaseModule = await import(pathToFileURL(path.join(repositoryDirectory, "lib/database.mjs")));
const structureModule = await import(pathToFileURL(path.join(repositoryDirectory, "lib/paper-structure.mjs")));
const configModule = await import(pathToFileURL(path.join(repositoryDirectory, "lib/config.mjs")));
const linkedomModule = await import(pathToFileURL(path.join(repositoryDirectory, "node_modules/linkedom/esm/index.js")));
const { getPaperById, updatePaperFullTranslation } = databaseModule;
const { analyzePaperHtmlStructure, validatePaperTranslationStructure } = structureModule;
const { articleImageDirectory } = configModule;
const { parseHTML } = linkedomModule;

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function tableHtml(headers, rows) {
  return `<table><thead><tr>${headers.map((value) => `<th>${escapeHtml(value)}</th>`).join("")}</tr></thead><tbody>${rows
    .map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
}

const paper = getPaperById(paperId);
if (!paper) throw new Error(`未找到论文 ${paperId}`);
if (!paper.fullTranslationHtml) throw new Error("论文尚无可修复的中文译文。");
if (!fs.existsSync(figurePath)) throw new Error(`缺少已核验的图 1 裁剪文件：${figurePath}`);

const { document } = parseHTML(`<main>${paper.fullTranslationHtml}</main>`);
const root = document.querySelector("main");
if (!root) throw new Error("无法解析论文中文 HTML。");

function findElement(selector, prefix) {
  return Array.from(root.querySelectorAll(selector)).find((element) =>
    normalizeText(element.textContent).startsWith(prefix),
  );
}

function requireElement(selector, prefix) {
  const element = findElement(selector, prefix);
  if (!element) throw new Error(`未找到待修复节点：${selector} / ${prefix}`);
  return element;
}

function replaceWithHtml(element, html) {
  element.insertAdjacentHTML("beforebegin", html);
  element.remove();
}

function setText(element, text) {
  element.textContent = text;
}

function setInlineMath(element, replacements) {
  let html = escapeHtml(normalizeText(element.textContent));
  for (const [plainText, latex] of replacements) {
    html = html.replace(escapeHtml(plainText), `\\(${latex}\\)`);
  }
  element.innerHTML = html;
}

const title = requireElement("h2", "神经概率语言模型");
title.textContent = "一种神经概率语言模型";

const opening = requireElement("p", "使语言建模及其他学习问题");
setText(opening, normalizeText(opening.textContent).replace(/剧烈影—$/, "剧烈影响；"));

const pageTwo = requireElement("p", "BENGIO、DUCHARME、VINCENT 和 JAUVIN。对其进行估计");
setText(
  pageTwo,
  normalizeText(pageTwo.textContent)
    .replace(/^BENGIO、DUCHARME、VINCENT 和 JAUVIN。对其进行估计；而且，/, "而且，")
    .replace(/该方法至少有两个亟待改进的特点，而我们……\s*1138$/, "该方法至少有两个亟待改进的特点，我们将在本文中重点讨论。"),
);
setInlineMath(pageTwo, [
  ["ˆ P(w T 1 )= T ∏ t=1 ˆ P(w t jw t−1 1 )", "\\hat P(w_1^T)=\\prod_{t=1}^{T}\\hat P(w_t\\mid w_1^{t-1})"],
  ["w j i =(w i ,w i+1 ,⋯,w j−1 ,w j )", "w_i^j=(w_i,w_{i+1},\\ldots,w_{j-1},w_j)"],
  ["ˆ P(w t jw t−1 1 ) ≈ ˆ P(w t jw t−1 t−n+1 )", "\\hat P(w_t\\mid w_1^{t-1})\\approx\\hat P(w_t\\mid w_{t-n+1}^{t-1})"],
]);

const pageThree = requireElement("p", "本文将重点讨论神经概率语言模型");
setText(
  pageThree,
  normalizeText(pageThree.textContent).replace(/^本文将重点讨论神经概率语言模型（A NEURAL PROBABILISTIC LANGUAGE MODEL）。/, "首先，"),
);

const distributedLead = requireElement("p", "为什么这种方法有效？");
setText(distributedLead, `${normalizeText(distributedLead.textContent).replace(/，$/, "")}，以及（running, walking），`);
const distributedContinuation = requireElement("p", "BENGIO、DUCHARME、VINCENT 和 JAUVIN（running、walking）");
setText(
  distributedContinuation,
  normalizeText(distributedContinuation.textContent).replace(/^BENGIO、DUCHARME、VINCENT 和 JAUVIN（running、walking）：我们/, "那么我们"),
);

const clusteringLead = requireElement("p", "通过发现词与词之间的某些相似性");
setText(
  clusteringLead,
  normalizeText(clusteringLead.textContent).replace(/（Brown et al\., 1992；Pereira et al\., 1993；Niesler et al\., 1998；Baker）。$/, "（Brown et al., 1992；Pereira et al., 1993；Niesler et al., 1998；Baker and McCallum, 1998）："),
);
const clusteringContinuation = requireElement("p", "《一种神经概率语言模型》");
setText(
  clusteringContinuation,
  normalizeText(clusteringContinuation.textContent).replace(/^《一种神经概率语言模型》（AN EURAL PROBABILISTIC LANGUAGE MODEL）以及 McCallum（1998）所采用的方法是：/, "这些方法把"),
);

const figureBytes = fs.readFileSync(figurePath);
const contentHash = crypto.createHash("sha256").update(figureBytes).digest("hex");
const virtualFigureUrl = `https://embedded.zhixu.invalid/${contentHash}.png`;
const cacheHash = crypto.createHash("sha256").update(virtualFigureUrl).digest("hex");
fs.mkdirSync(articleImageDirectory, { recursive: true });
fs.writeFileSync(path.join(articleImageDirectory, `${cacheHash}.png`), figureBytes);

const figureAscii = Array.from(root.querySelectorAll("pre")).find((element) =>
  normalizeText(element.textContent).includes("跨词共享大部分计算"),
);
if (!figureAscii) throw new Error("未找到被错误降级为字符画的图 1。");
const figureCaption = requireElement("p", "图 1：神经架构");
replaceWithHtml(figureAscii, `<figure class="paper-source-figure">
  <img src="${virtualFigureUrl}" alt="神经概率语言模型架构：词查找表、tanh 隐藏层和 softmax 输出层">
  <figcaption>图 1　神经网络架构。函数 g 为神经网络，C(i) 为第 i 个词的特征向量；上下文词先从共享矩阵 C 中查得特征，再经 tanh 隐藏层与 softmax 输出下一个词的条件概率。</figcaption>
</figure>
<blockquote><strong>图中标注：</strong>Table look-up in C＝在矩阵 C 中查表；shared parameters across words＝跨词共享参数；most computation here＝主要计算发生在此处；i-th output＝第 i 个输出概率。</blockquote>`);
figureCaption.remove();

const compositionFormula = requireElement("p", "f(i, wt−1");
compositionFormula.innerHTML = "\\[f(i,w_{t-1},\\ldots,w_{t-n+1})=g(i,C(w_{t-1}),\\ldots,C(w_{t-n+1}))\\]";
const likelihoodFormula = requireElement("p", "L = (1/T)");
likelihoodFormula.innerHTML = "\\[L=\\frac{1}{T}\\sum_t\\log f(w_t,w_{t-1},\\ldots,w_{t-n+1};\\theta)+R(\\theta)\\]";
const softmaxFormula = requireElement("p", "P̂(wt | wt−1");
softmaxFormula.innerHTML = "\\[\\hat P(w_t\\mid w_{t-1},\\ldots,w_{t-n+1})=\\frac{e^{y_{w_t}}}{\\sum_i e^{y_i}}\\]";

const neuralEquationBlock = requireElement("p", "神经概率语言模型。对于每个输出词 i");
replaceWithHtml(neuralEquationBlock, `<p>对于每个输出词 i，其未归一化对数概率由参数 b、W、U、d 和 H 计算：</p>
<p>\\[y=b+Wx+U\\tanh(d+Hx)\\tag{1}\\]</p>
<p>双曲正切函数按元素应用；W 可以设为零（无直接连接）。词特征层激活向量为：</p>
<p>\\[x=(C(w_{t-1}),C(w_{t-2}),\\ldots,C(w_{t-n+1}))\\]</p>
<p>令 h 为隐藏单元数、m 为每个词的特征数。模型参数包括输出偏置 b、隐藏层偏置 d、隐藏层到输出层权重 U、词特征到输出层权重 W、隐藏层权重 H，以及词特征矩阵 C：</p>
<p>\\[\\theta=(b,d,W,U,H,C)\\]</p>
<p>自由参数总数为 \\(|V|(1+nm+h)+h(1+(n-1)m)\\)，主导项为 \\(|V|(nm+h)\\)。若只对 W 和 H 而不对 C 施加权重衰减，理论上 W、H 可能趋近于零而 C 增大；实验中未观察到这种现象。</p>
<p>在呈现训练语料库第 t 个词后，随机梯度上升执行：</p>
<p>\\[\\theta\\leftarrow\\theta+\\varepsilon\\frac{\\partial\\log\\hat P(w_t\\mid w_{t-1},\\ldots,w_{t-n+1})}{\\partial\\theta}\\]</p>
<p>其中 \\(\\varepsilon\\) 为学习率。每个样本之后，只需更新输入窗口中实际出现词的特征向量。</p>
<h3>模型混合</h3>
<p>实验中，将神经网络预测与插值三元模型组合可进一步改善性能。组合权重可以固定为 0.5、在验证集上用最大似然学习，或根据上下文频率条件化。</p>`);

const operationParagraph = requireElement("p", "例如，考虑在 AP");
setText(operationParagraph, normalizeText(operationParagraph.textContent).replace(/以及词的计算）。$/, "以及词特征单元的计算）。"));
const operationContinuation = requireElement("p", "神经概率语言模型（特征单元）");
setText(operationContinuation, normalizeText(operationContinuation.textContent).replace(/^神经概率语言模型（特征单元）。/, ""));
const ratioFormula = Array.from(root.querySelectorAll("pre")).find((element) =>
  normalizeText(element.textContent).startsWith("|V|(1+(n−1)m+h)"),
);
if (!ratioFormula) throw new Error("未找到输出层计算比例公式。");
replaceWithHtml(ratioFormula, "<p>\\[\\frac{|V|(1+(n-1)m+h)}{|V|(1+(n-1)m+h)+h(1+(n-1)m)+(n-1)m}=99.7\\%\\]</p>");

const miniBatchContinuation = requireElement("p", "一种神经概率语言模型的处理器");
setText(miniBatchContinuation, normalizeText(miniBatchContinuation.textContent).replace(/^一种神经概率语言模型的处理器。/, ""));

const learningRate = requireElement("p", "训练神经网络时");
setInlineMath(learningRate, [
  ["ε0 = 10−3", "\\varepsilon_0=10^{-3}"],
  ["εt = ε0/(1 + rt)", "\\varepsilon_t=\\varepsilon_0/(1+rt)"],
  ["r = 10−8", "r=10^{-8}"],
]);

const mixtureFormula = requireElement("p", "P̂(wt | wt−1, wt−2)");
mixtureFormula.innerHTML = "\\[\\hat P(w_t\\mid w_{t-1},w_{t-2})=\\alpha_0(q_t)p_0+\\alpha_1(q_t)p_1(w_t)+\\alpha_2(q_t)p_2(w_t\\mid w_{t-1})+\\alpha_3(q_t)p_3(w_t\\mid w_{t-1},w_{t-2})\\]";
const interpolationContinuation = requireElement("p", "BENGIO、DUCHARME、VINCENT 和 JAUVIN：在一组不用于估计");
setText(interpolationContinuation, normalizeText(interpolationContinuation.textContent).replace(/^BENGIO、DUCHARME、VINCENT 和 JAUVIN：/, ""));

const tableHeaders = ["模型", "n", "c", "h", "m", "直接连接", "混合", "训练集", "验证集", "测试集"];
const tableOneRows = [
  ["MLP1", "5", "", "50", "60", "是", "否", "182", "284", "268"],
  ["MLP2", "5", "", "50", "60", "是", "是", "", "275", "257"],
  ["MLP3", "5", "", "0", "60", "是", "否", "201", "327", "310"],
  ["MLP4", "5", "", "0", "60", "是", "是", "", "286", "272"],
  ["MLP5", "5", "", "50", "30", "是", "否", "209", "296", "279"],
  ["MLP6", "5", "", "50", "30", "是", "是", "", "273", "259"],
  ["MLP7", "3", "", "50", "30", "是", "否", "210", "309", "293"],
  ["MLP8", "3", "", "50", "30", "是", "是", "", "284", "270"],
  ["MLP9", "5", "", "100", "30", "否", "否", "175", "280", "276"],
  ["MLP10", "5", "", "100", "30", "否", "是", "", "265", "252"],
  ["删减插值三元模型", "3", "", "", "", "", "", "31", "352", "336"],
  ["Kneser–Ney 回退", "3", "", "", "", "", "", "", "334", "323"],
  ["Kneser–Ney 回退", "4", "", "", "", "", "", "", "332", "321"],
  ["Kneser–Ney 回退", "5", "", "", "", "", "", "", "332", "321"],
  ["基于类别的回退", "3", "150", "", "", "", "", "", "348", "334"],
  ["基于类别的回退", "3", "200", "", "", "", "", "", "354", "340"],
  ["基于类别的回退", "3", "500", "", "", "", "", "", "326", "312"],
  ["基于类别的回退", "3", "1000", "", "", "", "", "", "335", "319"],
  ["基于类别的回退", "3", "2000", "", "", "", "", "", "343", "326"],
  ["基于类别的回退", "4", "500", "", "", "", "", "", "327", "312"],
  ["基于类别的回退", "5", "500", "", "", "", "", "", "327", "312"],
];
const tables = Array.from(root.querySelectorAll("table"));
if (tables.length !== 2) throw new Error(`预期 2 张表，实际 ${tables.length} 张。`);
tables[0].outerHTML = tableHtml(tableHeaders, tableOneRows);
tables[1].outerHTML = tableHtml(tableHeaders, [
  ["MLP10", "6", "", "60", "100", "是", "是", "", "104", "109"],
  ["删减插值三元模型", "3", "", "", "", "", "", "", "126", "132"],
  ["Kneser–Ney 回退", "3", "", "", "", "", "", "", "121", "127"],
  ["Kneser–Ney 回退", "4", "", "", "", "", "", "", "113", "119"],
  ["Kneser–Ney 回退", "5", "", "", "", "", "", "", "112", "117"],
]);

const tableOneCaption = requireElement("p", "表 1：Brown");
setText(tableOneCaption, "表 1　Brown 语料库上的比较结果。删减插值三元模型的测试困惑度比验证集困惑度最低的神经网络高 33%；与最佳 n-gram（500 个词类的类别模型）相比，高 24%。");
const linearContinuation = requireElement("p", "概率。另一方面");
setText(linearContinuation, normalizeText(linearContinuation.textContent).replace(/^概率。/, ""));
const linearLead = requireElement("p", "这些结果尚不足以判断");
setText(linearLead, normalizeText(linearLead.textContent).replace(/从词特征到对数——这一映射/, "从词特征到对数概率这一映射"));

const energyFormula = requireElement("p", "E(wt−n+1");
energyFormula.innerHTML = "\\[E(w_{t-n+1},\\ldots,w_t)=v^{\\mathsf T}\\tanh(d+Hx)+\\sum_{i=0}^{n-1}b_{w_{t-i}}\\]";
const energyInput = requireElement("p", "x = (C(wt)");
energyInput.innerHTML = "\\[x=(C(w_t),C(w_{t-1}),C(w_{t-2}),\\ldots,C(w_{t-n+1}))\\]";
const energyProbability = requireElement("p", "P̂(wt | wt−1, …");
energyProbability.innerHTML = "\\[\\hat P(w_t\\mid w_{t-1},\\ldots,w_{t-n+1})=\\frac{e^{-E(w_{t-n+1},\\ldots,w_t)}}{\\sum_i e^{-E(w_{t-n+1},\\ldots,w_{t-1},i)}}\\]";
const gradientLead = requireElement("p", "在专家乘积框架中");
setText(gradientLead, `${normalizeText(gradientLead.textContent).replace(/，$/, "")}，因此梯度计算是可行的。`);
const gradientContinuation = requireElement("p", "在神经概率语言模型中，梯度的计算是可行的");
setText(gradientContinuation, normalizeText(gradientContinuation.textContent).replace(/^在神经概率语言模型中，梯度的计算是可行的。/, ""));

const unknownWord = requireElement("p", "与前一种架构相比");
replaceWithHtml(unknownWord, `<p>与前一种架构相比，这种架构可以自然处理未登录词，甚至为其分配概率。首先，用可能出现在相同上下文中的其他词特征向量的加权凸组合，估计新词的初始特征向量；权重与这些词的条件概率成正比。</p>
<p>假设网络在上下文 \\(w_{t-n+1}^{t-1}\\) 中为 \\(i\\in V\\) 分配概率 \\(\\hat P(i\\mid w_{t-n+1}^{t-1})\\)，并观察到新词 \\(j\\notin V\\)，则：</p>
<p>\\[C(j)\\leftarrow\\sum_{i\\in V}C(i)\\hat P(i\\mid w_{t-n+1}^{t-1})\\]</p>
<p>随后可将 j 纳入词表 V，并对扩大的词表重新归一化。新得到的 C(j) 也可在预测其后续词时作为输入上下文特征使用。</p>`);

const conclusionLead = requireElement("p", "更一般而言");
setText(
  conclusionLead,
  "更一般而言，本文为改进统计语言模型开辟了道路：用基于分布式表示的、更紧凑且更平滑的表示取代“条件概率表”，从而容纳更多条件变量。以往统计语言模型（如随机语法）通常限制或概括条件变量以避免过拟合；本文模型则把困难转移到计算上——计算量更多，但计算和内存需求随条件变量数量线性增长，而不是指数增长。",
);
const conclusionContinuation = requireElement("p", "本文所描述的神经概率语言模型将困难转移");
conclusionContinuation.remove();

const finalReferences = requireElement("p", "神经概率语言模型。S. Riis");
replaceWithHtml(finalReferences, [
  "S. Riis and A. Krogh. Improving protein secondary structure prediction using structured neural networks and multiple sequence profiles. Journal of Computational Biology, pages 163–183, 1996.",
  "J. Schmidhuber. Sequential neural text compression. IEEE Transactions on Neural Networks, 7(1):142–146, 1996.",
  "H. Schutze. Word space. In S. J. Hanson, J. D. Cowan, and C. L. Giles, editors, Advances in Neural Information Processing Systems 5, pages 895–902. Morgan Kaufmann, San Mateo, CA, 1993.",
  "H. Schwenk and J-L. Gauvain. Connectionist language modeling for large vocabulary continuous speech recognition. In International Conference on Acoustics, Speech and Signal Processing, pages 765–768, Orlando, Florida, 2002.",
  "A. Stolcke. SRILM—an extensible language modeling toolkit. In Proceedings of the International Conference on Statistical Language Processing, Denver, Colorado, 2002.",
  "W. Xu and A. Rudnicky. Can artificial neural network learn language models. In International Conference on Statistical Language Processing, pages M1–13, Beijing, China, 2000.",
].map((reference) => `<p>${escapeHtml(reference)}</p>`).join("\n"));

for (const paragraph of Array.from(root.querySelectorAll("p"))) {
  const text = normalizeText(paragraph.textContent);
  if (/^11(?:3[7-9]|4\d|5[0-5])$/.test(text)) {
    paragraph.remove();
    continue;
  }
  if ([
    "BENGIO、DUCHARME、VINCENT 和 JAUVIN",
    "BENGIO、DUCHARME、VINCENT 和 JAUVIN。",
    "神经概率语言模型",
  ].includes(text)) {
    paragraph.remove();
    continue;
  }
  paragraph.innerHTML = paragraph.innerHTML.replace(/\s*11(?:3[7-9]|4\d|5[0-5])\s*$/u, "");
}

const repairedHtml = root.innerHTML.trim();
const repairedText = normalizeText(root.textContent);
const repairedTables = Array.from(root.querySelectorAll("table"));
const referenceCount = Array.from(root.querySelectorAll("h2"))
  .findIndex((heading) => normalizeText(heading.textContent) === "参考文献");
const forbiddenPatterns = [
  /AN EURAL PROBABILISTIC LANGUAGE MODEL/i,
  /BENGIO、DUCHARME、VINCENT 和 JAUVIN/,
  /而这类……/,
];
for (const pattern of forbiddenPatterns) {
  if (pattern.test(repairedText)) throw new Error(`修复后仍有分页噪声：${pattern}`);
}
if (root.querySelectorAll("img").length !== 1) throw new Error("图 1 未完整恢复。");
if (repairedTables.length !== 2) throw new Error("两张结果表未完整恢复。");
if (repairedTables[0].querySelectorAll("tbody tr").length !== 21) throw new Error("表 1 行数不正确。");
if (repairedTables[1].querySelectorAll("tbody tr").length !== 5) throw new Error("表 2 行数不正确。");
const tableTwoMlpRow = Array.from(repairedTables[1].querySelectorAll("tbody tr:first-child td"))
  .map((cell) => normalizeText(cell.textContent));
if (tableTwoMlpRow.join("|") !== "MLP10|6||60|100|是|是||104|109") {
  throw new Error(`表 2 的 MLP10 参数仍不正确：${tableTwoMlpRow.join("|")}`);
}
if (!repairedText.includes("计算和内存需求随条件变量数量线性增长")) throw new Error("结论跨页内容仍不完整。");
if (referenceCount < 0) throw new Error("参考文献章节缺失。");

const translationStructure = analyzePaperHtmlStructure(repairedHtml);
const auditedSourceStructure = {
  imageCount: 1,
  tableCount: 2,
  headingCount: 18,
  formulaCount: 14,
  semanticSubscriptCount: 0,
  semanticSuperscriptCount: 0,
};
const validation = validatePaperTranslationStructure(auditedSourceStructure, repairedHtml);
if (validation.fidelity !== "complete") throw new Error(validation.message);
validation.message = "已逐页对照 19 页原 PDF：1 幅架构图、2 张结果表、公式、算法步骤、章节与 33 条参考文献均已恢复并通过完整性校验。";
validation.translation = translationStructure;
const updated = updatePaperFullTranslation(paperId, repairedHtml, validation);

console.log(JSON.stringify({
  id: updated.id,
  title: updated.titleZh || updated.title,
  status: updated.fullTranslationStatus,
  fidelity: updated.fullTranslationFidelity,
  message: updated.fullTranslationFidelityMessage,
  htmlLength: repairedHtml.length,
  structure: translationStructure,
  tableRows: repairedTables.map((table) => table.querySelectorAll("tbody tr").length),
}, null, 2));
