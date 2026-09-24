/** Local-only diagrams. Preserve the definition if rendering fails; never execute site JS. */
let enginePromise;
let sequence = 0;

export function safeDiagramSource(source) {
  const text = String(source || "");
  if (text.length > 30_000) throw new Error("图定义过大");
  // Page-supplied directives/frontmatter cannot override security or inject theme CSS.
  return text.replace(/^\s*---\s*\n[\s\S]*?\n---\s*\n/, "")
    .replace(/%%\{[\s\S]*?\}%%/g, "")
    .replace(/^\s*(?:click|style|classDef|linkStyle)\s+.*$/gm, "").trim();
}

export async function renderArticleDiagrams(root) {
  const nodes = [...root.querySelectorAll('pre[data-zhixu-diagram="mermaid"]')].filter((node) => !node.dataset.diagramStarted);
  if (!nodes.length) return;
  for (const pre of nodes) {
    pre.dataset.diagramStarted = "true";
    const figure = document.createElement("figure");
    figure.className = "article-diagram";
    const status = document.createElement("figcaption");
    status.textContent = "正在本机绘制图示…";
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "查看图定义";
    pre.before(figure);
    details.append(summary, pre);
    figure.append(status, details);
    try {
      const source = safeDiagramSource(pre.textContent);
      enginePromise ||= import("/vendor/mermaid/mermaid.esm.min.mjs").then(({ default: engine }) => {
        engine.initialize({ startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, maxTextSize: 30_000, maxEdges: 200, htmlLabels: false, flowchart: { htmlLabels: false }, fontFamily: "Arial, Microsoft YaHei, sans-serif" });
        return engine;
      }).catch((error) => { enginePromise = null; throw error; });
      const engine = await enginePromise;
      const { svg } = await engine.render(`zhixu-diagram-${++sequence}`, source);
      // SVG runs as an image, never as active application DOM. No bindFunctions or links.
      const image = document.createElement("img");
      image.alt = "文档流程图";
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      figure.prepend(image);
      status.textContent = "流程图 · 根据原文定义在本机绘制";
    } catch {
      status.textContent = "图示暂时无法绘制，原始图定义已保留，可展开查看。";
      details.open = true;
    }
  }
}
