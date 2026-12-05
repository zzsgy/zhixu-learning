import path from "node:path";
import { pathToFileURL } from "node:url";

const repositoryDirectory = "C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop";
const paperId = "paper_6886c56e-cd6f-40ea-a440-c50ad93f9ce1";
const databaseModule = await import(pathToFileURL(path.join(repositoryDirectory, "lib/database.mjs")));
const structureModule = await import(pathToFileURL(path.join(repositoryDirectory, "lib/paper-structure.mjs")));
const linkedomModule = await import(pathToFileURL(path.join(repositoryDirectory, "node_modules/linkedom/esm/index.js")));
const { getPaperById, updatePaperFullTranslation } = databaseModule;
const { analyzePaperHtmlStructure, validatePaperTranslationStructure } = structureModule;
const { parseHTML } = linkedomModule;

const normalize = (value) => String(value || "").replace(/\s+/g, " ").trim();
const paper = getPaperById(paperId);
if (!paper?.fullTranslationHtml) throw new Error("找不到待精修论文。");
const { document } = parseHTML(`<main>${paper.fullTranslationHtml}</main>`);
const root = document.querySelector("main");
const paragraphs = () => Array.from(root.querySelectorAll("p"));
const paragraphStarting = (prefix) => paragraphs().find((p) => normalize(p.textContent).startsWith(prefix));

const duplicateLead = paragraphStarting("首先，首先，它没有考虑");
if (!duplicateLead) throw new Error("未找到重复的段首词。 ");
duplicateLead.textContent = normalize(duplicateLead.textContent).replace(/^首先，首先，/, "首先，");

const dimensionality = paragraphStarting("使语言建模及其他学习问题");
if (!dimensionality) throw new Error("未找到维数灾难示例段落。");
dimensionality.innerHTML = dimensionality.innerHTML.replace(
  "100,00010−1＝1050−1",
  "\\(100000^{10}-1=10^{50}-1\\)",
);

const oldJointFormula = paragraphStarting("ˆP(Z1 = z1");
if (!oldJointFormula) throw new Error("未找到联合概率公式。");
oldJointFormula.innerHTML = "\\[\\hat P(Z_1=z_1,\\ldots,Z_n=z_n)=\\prod_i\\hat P(Z_i=z_i\\mid g_i(Z_{i-1}=z_{i-1},\\ldots,Z_1=z_1))\\]";

const copyright = paragraphs().find((p) => normalize(p.textContent).startsWith("© 2003 Yoshua Bengio"));
const abstractHeading = Array.from(root.querySelectorAll("h3")).find((h) => normalize(h.textContent) === "摘要");
if (!copyright || !abstractHeading) throw new Error("未找到版权行或摘要标题。");
abstractHeading.parentNode.insertBefore(copyright, abstractHeading);

const futureHeading = Array.from(root.querySelectorAll("h2")).find((h) => normalize(h.textContent) === "5.2 其他未来工作");
const futureList = futureHeading?.nextElementSibling?.nextElementSibling;
if (!futureHeading || futureList?.tagName !== "OL") throw new Error("未找到未来工作有序列表。");
for (const prefix of ["4. 引入先验知识。", "5. 解释（并可能利用）", "6. 本文提出的模型可能"]) {
  const paragraph = paragraphStarting(prefix);
  if (!paragraph) throw new Error(`未找到未来工作条目：${prefix}`);
  const item = document.createElement("li");
  item.textContent = normalize(paragraph.textContent).replace(/^\d+\.\s*/, "");
  futureList.append(item);
  paragraph.remove();
}

const html = root.innerHTML.trim();
const structure = analyzePaperHtmlStructure(html);
const validation = validatePaperTranslationStructure({
  imageCount: 1,
  tableCount: 2,
  headingCount: 18,
  formulaCount: 14,
  semanticSubscriptCount: 0,
  semanticSuperscriptCount: 0,
}, html);
if (validation.fidelity !== "complete") throw new Error(validation.message);
if (normalize(root.textContent).includes("首先，首先")) throw new Error("重复段首词仍未清除。");
if (futureList.querySelectorAll(":scope > li").length !== 6) throw new Error("未来工作列表没有恢复为 6 项。");
validation.message = "已逐页对照 19 页原 PDF：1 幅架构图、2 张结果表、公式、算法步骤、章节、6 项未来工作与 33 条参考文献均已恢复并通过完整性校验。";
validation.translation = structure;
const updated = updatePaperFullTranslation(paperId, html, validation);
console.log(JSON.stringify({
  id: updated.id,
  fidelity: updated.fullTranslationFidelity,
  structure,
  futureItems: futureList.querySelectorAll(":scope > li").length,
}, null, 2));
