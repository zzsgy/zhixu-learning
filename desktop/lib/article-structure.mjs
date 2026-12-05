/** Preserve technical-document structures without executing source-site scripts or MDX. */
import { parseHTML } from "linkedom";

const docSelectors = [".mdx-content", ".theme-doc-markdown", ".vp-doc", ".md-content__inner"];
const headingKey = (text) => String(text || "").replace(/[\u200b-\u200d#*`]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

export function findArticleContentRoot(document) {
  for (const selector of docSelectors) {
    const roots = document.querySelectorAll(selector);
    if (roots.length === 1 && roots[0].textContent.trim().length >= 180) return roots[0];
  }
  for (const selector of ["article", "main", '[role="main"]']) {
    const roots = document.querySelectorAll(selector);
    if (roots.length === 1 && roots[0].textContent.trim().length >= 180) return roots[0];
  }
  return null;
}

export function isTechnicalArticleRoot(root) {
  return Boolean(root && docSelectors.some((selector) => root.matches(selector)));
}

/** Narrow to the body; never turn surrounding navigation, scripts or controls into prose. */
export function cleanArticleContentRoot(root) {
  const copy = root.cloneNode(true);
  for (const node of copy.querySelectorAll('nav,aside,footer,script,style,button,[role="navigation"],.source-links,.header-anchor,a[aria-label="Link to heading"]')) node.remove();
  if (isTechnicalArticleRoot(root)) {
    // Documentation headings wrap labels in layout divs and anchor SVGs. Flatten those
    // wrappers before the generic rich-text heading repair can mistake them for paragraphs.
    for (const heading of copy.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      for (const icon of heading.querySelectorAll('svg,[aria-hidden="true"]')) icon.remove();
      heading.textContent = heading.textContent.replace(/[\u200b-\u200d]/g, "").trim();
    }
    // Syntax-highlighting spans carry no source semantics; keep literal code text intact.
    for (const pre of copy.querySelectorAll("pre")) pre.textContent = pre.textContent;
  }
  for (const span of [...copy.children].filter((node) => node.tagName === "SPAN")) {
    const paragraph = copy.ownerDocument.createElement("p");
    paragraph.append(...Array.from(span.childNodes));
    span.replaceWith(paragraph);
  }
  return copy;
}

/** Read fenced Mermaid only, never evaluate Markdown/MDX JavaScript. */
export function readMarkdownDiagrams(markdown) {
  const diagrams = [];
  let heading = "";
  let fence = null;
  for (const line of String(markdown).split(/\r?\n/)) {
    if (fence) {
      if (new RegExp(`^\\s{0,3}${fence.character}{${fence.length},}\\s*$`).test(line)) {
        if (fence.mermaid) diagrams.push({ heading, source: fence.lines.join("\n") });
        fence = null;
      } else fence.lines.push(line);
      continue;
    }
    const opening = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (opening) {
      fence = { character: opening[1][0], length: opening[1].length, mermaid: /^mermaid(?:\s|$)/i.test(opening[2].trim()), lines: [] };
    } else {
      const title = line.match(/^#{1,6}\s+(.+)$/);
      if (title) heading = headingKey(title[1]);
    }
  }
  if (fence?.mermaid) throw new Error("文档的 Mermaid 图定义不完整，已停止导入。");
  return diagrams;
}

// Some documentation themes render the page title next to, not inside, the
// Markdown body. Only inherit an unambiguous preceding title in its main scope.
function precedingArticleTitle(root) {
  const scope = root.closest('article,main,[role="main"]') || root.ownerDocument.body;
  if (!scope) return "";
  const titles = [...scope.querySelectorAll("h1")].filter((node) =>
    !node.closest('nav,aside,footer,[role="navigation"],[hidden],[aria-hidden="true"]'));
  if (titles.length !== 1 || root.contains(titles[0])) return "";
  const order = [...scope.querySelectorAll("*")];
  return order.indexOf(titles[0]) < order.indexOf(root) ? headingKey(titles[0].textContent) : "";
}

export async function restoreArticleDiagrams(document, sourceUrl, fetchSource) {
  const root = findArticleContentRoot(document);
  if (!root) return;
  for (const node of root.querySelectorAll("pre.mermaid,div.mermaid,code.language-mermaid")) {
    if (node.querySelector("svg")) continue;
    const pre = document.createElement("pre");
    pre.setAttribute("data-zhixu-diagram", "mermaid");
    pre.textContent = node.textContent;
    (node.tagName === "CODE" && node.parentElement?.tagName === "PRE" ? node.parentElement : node).replaceWith(pre);
  }
  const placeholders = [...root.querySelectorAll('template[data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"],.mermaid:has(svg)')];
  if (!placeholders.length) return;
  const href = document.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute("href");
  if (!href) throw new Error("正文含尚未生成的动态图或组件，且未提供可恢复的 Markdown 源；已停止导入，请使用完整页面来源。");
  const alternate = new URL(href, sourceUrl);
  if (alternate.origin !== sourceUrl.origin) throw new Error("文档 Markdown 源不是同源地址，已停止自动恢复动态图。");
  const markdown = await fetchSource(alternate.href);
  if (markdown.finalUrl.origin !== sourceUrl.origin || !/^(?:text\/markdown|text\/plain)/i.test(markdown.contentType)) {
    throw new Error("文档 Markdown 源返回了非预期内容，无法核对动态图。");
  }
  const diagrams = readMarkdownDiagrams(markdown.text);
  const headings = new Map();
  let heading = precedingArticleTitle(root);
  for (const node of root.querySelectorAll('h1,h2,h3,h4,h5,h6,template[data-dgst],.mermaid')) {
    if (/^H[1-6]$/.test(node.tagName)) heading = headingKey(node.textContent);
    else headings.set(node, heading);
  }
  if (diagrams.length !== placeholders.length || diagrams.some((diagram, index) => diagram.heading !== headings.get(placeholders[index]))) {
    throw new Error("动态图数量或章节位置与 Markdown 源不一致，已停止导入，避免错放或遗漏图表。");
  }
  placeholders.forEach((node, index) => {
    const pre = document.createElement("pre");
    pre.setAttribute("data-zhixu-diagram", "mermaid");
    pre.textContent = diagrams[index].source;
    node.replaceWith(pre);
  });
}

/** Compare normalized structure contents, not only counts (duplicate blocks remain significant). */
export function articleStructure(html) {
  const { document } = parseHTML(`<main>${html}</main>`);
  const root = document.querySelector("main");
  const normalize = (value) => String(value || "").replace(/\s+/g, " ").trim();
  return {
    code: [...root.querySelectorAll("pre")].map((node) => normalize(node.textContent)),
    tables: [...root.querySelectorAll("table")].map((node) => normalize(node.textContent)),
    images: [...root.querySelectorAll("img")].map((node) => node.getAttribute("src")),
  };
}

export function hasAllArticleStructures(expectedHtml, actualHtml) {
  const expected = articleStructure(expectedHtml);
  const actual = articleStructure(actualHtml);
  return Object.keys(expected).every((key) => {
    const remaining = [...actual[key]];
    return expected[key].every((value) => {
      const index = remaining.indexOf(value);
      if (index < 0) return false;
      remaining.splice(index, 1);
      return true;
    });
  });
}

/**
 * Restore table span attributes from the cleaned source without rewriting translated text.
 *
 * Codex translates cell contents but may omit colspan/rowspan because most translated tags
 * are intentionally attribute-free. Only restore spans when every table, row and cell still
 * has a one-to-one positional match; real truncation must continue to fail closed.
 */
export function restoreArticleTranslationTableSpans(sourceHtml, translatedHtml) {
  const read = (html) => parseHTML(`<main>${html}</main>`).document.querySelector("main");
  const source = read(sourceHtml);
  const translated = read(translatedHtml);
  const sourceTables = [...source.querySelectorAll("table")];
  const translatedTables = [...translated.querySelectorAll("table")];
  const mismatch = () => {
    throw new Error("文章译文的 table 结构与原文不一致，拒绝保存残缺译文。");
  };
  if (sourceTables.length !== translatedTables.length) mismatch();
  for (let tableIndex = 0; tableIndex < sourceTables.length; tableIndex += 1) {
    const sourceRows = [...sourceTables[tableIndex].querySelectorAll("tr")];
    const translatedRows = [...translatedTables[tableIndex].querySelectorAll("tr")];
    if (sourceRows.length !== translatedRows.length) mismatch();
    for (let rowIndex = 0; rowIndex < sourceRows.length; rowIndex += 1) {
      const cells = (row) => [...row.children].filter((cell) => ["TH", "TD"].includes(cell.tagName));
      const sourceCells = cells(sourceRows[rowIndex]);
      const translatedCells = cells(translatedRows[rowIndex]);
      if (sourceCells.length !== translatedCells.length) mismatch();
      for (let cellIndex = 0; cellIndex < sourceCells.length; cellIndex += 1) {
        for (const attribute of ["colspan", "rowspan"]) {
          const sourceValue = sourceCells[cellIndex].getAttribute(attribute);
          translatedCells[cellIndex].removeAttribute(attribute);
          if (sourceValue && sourceValue !== "1") {
            translatedCells[cellIndex].setAttribute(attribute, sourceValue);
          }
        }
      }
    }
  }
  return translated.innerHTML;
}

export function assertArticleTranslationStructure(sourceHtml, translatedHtml) {
  const read = (html) => parseHTML(`<main>${html}</main>`).document.querySelector("main");
  const source = read(sourceHtml);
  const translated = read(translatedHtml);
  for (const selector of ["pre", "img", "table"]) {
    const originals = [...source.querySelectorAll(selector)];
    const copies = [...translated.querySelectorAll(selector)];
    const signature = (node) => selector === "pre" ? `${node.getAttribute("data-zhixu-diagram") || ""}\n${node.textContent.replace(/\r\n/g, "\n")}`
      : selector === "img" ? node.getAttribute("src")
      : JSON.stringify([...node.querySelectorAll("tr")].map((row) => [...row.querySelectorAll("th,td")].map((cell) => [cell.getAttribute("colspan") || "1", cell.getAttribute("rowspan") || "1"])));
    if (originals.length !== copies.length || originals.some((node, index) => signature(node) !== signature(copies[index]))) {
      throw new Error(`文章译文的 ${selector} 结构与原文不一致，拒绝保存残缺译文。`);
    }
  }
  const sourceLinks = [...source.querySelectorAll("a[href]")].map((node) => node.getAttribute("href"));
  const translatedLinks = [...translated.querySelectorAll("a[href]")].map((node) => node.getAttribute("href"));
  if (sourceLinks.length !== translatedLinks.length
    || sourceLinks.some((href, index) => href !== translatedLinks[index])) {
    throw new Error("文章译文链接地址与原文不一致，拒绝保存残缺译文。");
  }
}
