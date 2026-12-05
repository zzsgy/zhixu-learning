import { parseHTML } from "linkedom";

const wordTags = new Set([
  "p", "div", "h1", "h2", "h3", "blockquote", "ul", "ol", "li", "pre", "code",
  "strong", "b", "em", "i", "u", "s", "span", "br", "a",
]);
const droppedTags = new Set(["script", "style", "noscript", "iframe", "object", "embed", "svg", "math", "form"]);

function safeLink(value) {
  const href = String(value || "").trim();
  return /^(https?:\/\/|mailto:)/i.test(href) ? href.slice(0, 2000) : "";
}

/** 清洗 Word 风格编辑器产生的 HTML，只保留离线笔记需要的语义标签。 */
export function sanitizeWordNoteHtml(value) {
  const { document } = parseHTML(`<main>${String(value || "")}</main>`);
  const root = document.querySelector("main");
  if (!root) return "";
  for (const element of [...root.querySelectorAll("*")].reverse()) {
    const tag = element.tagName.toLowerCase();
    if (!wordTags.has(tag)) {
      if (droppedTags.has(tag)) element.remove();
      else element.replaceWith(document.createTextNode(element.textContent || ""));
      continue;
    }
    const originalHref = tag === "a" ? element.getAttribute("href") : "";
    for (const attribute of [...element.attributes]) element.removeAttribute(attribute.name);
    if (tag === "a") {
      const href = safeLink(originalHref);
      if (href) element.setAttribute("href", href);
    }
  }
  return root.innerHTML.slice(0, 2_000_000);
}

/** 从安全富文本生成搜索与定时整理所需的纯文本。 */
export function wordNotePlainText(html) {
  const withBreaks = String(html || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-3]|blockquote|li|pre)>/gi, "\n");
  const { document } = parseHTML(`<main>${withBreaks}</main>`);
  return String(document.querySelector("main")?.textContent || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 2_000_000);
}

/** 规范化四种编辑器提交的数据；富文本必须在服务端再次清洗。 */
export function normalizeStandaloneNoteContent(noteType, payload = {}) {
  if (noteType === "word") {
    const html = sanitizeWordNoteHtml(payload.contentData?.html || "");
    return { contentText: wordNotePlainText(html), contentData: { html } };
  }
  return {
    contentText: String(payload.contentText || "").slice(0, 2_000_000),
    contentData: {},
  };
}
