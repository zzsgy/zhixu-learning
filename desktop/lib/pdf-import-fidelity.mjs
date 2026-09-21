/** Runtime counterpart of pdf-reading-fidelity; local, deterministic, no Codex dependency. */
import path from "node:path";
import { extractDocumentText, extractPdfReadingStructure, isPdfTextLayerCorrupted } from "./extractor.mjs";

export const pdfFidelityPolicyVersion = "pdf-reading-fidelity/1";

/** Structural checks cannot certify visual fidelity or semantic correctness. */
export function createPdfFidelityReport(structure, { text = "", extractionStatus = "complete" } = {}) {
  const entries = Object.entries(structure?.pageLayouts || {});
  const findings = [];
  let findingCount = 0;
  const add = (page, code) => {
    findingCount++;
    // Bound diagnostics for large or broken documents.
    if (findings.length < 40) findings.push({ page: Number(page) || null, code });
  };
  const stats = { pages: entries.length, sourcePanels: 0, formulaRegions: 0, tableRegions: 0, styledLines: 0 };
  if (!entries.length) add(null, "layout-unavailable");
  for (const [page, layout] of entries) {
    const width = Number(layout.pageWidth), height = Number(layout.pageHeight);
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) add(page, "invalid-page-geometry");
    if (layout.sourceLayoutWarning) add(page, "source-layout-degraded");
    const panels = layout.sourceBlocks || [];
    const formulaRegions = layout.mathRegions || [];
    const tableRegions = layout.tableRegions || [];
    stats.sourcePanels += panels.length;
    stats.formulaRegions += formulaRegions.length;
    stats.tableRegions += tableRegions.length;
    const lines = layout.structuredText?.body || [];
    stats.styledLines += lines.filter(line => line.sourceStyle).length;
    if (lines.some(line => line.sourceBlock && !panels.some(panel => panel.id === line.sourceBlock))) add(page, "orphan-source-panel");
    for (const region of [...formulaRegions, ...tableRegions]) {
      const values = [region.x, region.y, region.width, region.height].map(Number);
      if (!values.every(Number.isFinite) || values[2] <= 0 || values[3] <= 0
          || values[0] < -1 || values[1] < -1 || values[0] + values[2] > width + 1 || values[1] + values[3] > height + 1) {
        add(page, "invalid-region-geometry");
      }
    }
  }
  const needsOcr = text.trim().length < 80 || isPdfTextLayerCorrupted(text);
  if (needsOcr) add(null, "text-requires-ocr-review");
  if (extractionStatus.startsWith("failed:")) add(null, "text-extraction-failed");
  const status = !entries.length ? "source-only" : findingCount ? "needs-review" : "checked";
  const message = status === "checked"
    ? `PDF 保真流程已启用 · ${stats.pages} 页结构检查完成（非逐页视觉验收）`
    : needsOcr
      ? "PDF 保真检查提示：文字层不足或异常，请关注 OCR 状态；原件已保留。"
      : "PDF 保真检查提示：部分版面信息不可用或异常，请对照原版；原件已保留。";
  return {
    enabled: true, policyVersion: pdfFidelityPolicyVersion, status, message, stats,
    findingCount, findings, needsOcr,
    scope: "source-structure-only", visualReview: "not-performed", fontPolicy: "shared-reading-theme",
  };
}

/** Uploads enter this path without a browser flag or user switch. */
export async function extractImportWithPdfFidelity(input, dependencies = {}) {
  const extractText = dependencies.extractText || extractDocumentText;
  const extractStructure = dependencies.extractStructure || extractPdfReadingStructure;
  // Preserve existing index text, including text inside tables and figures.
  const isPdf = path.extname(input.originalName).toLowerCase() === ".pdf";
  // PDF.js 1.x expects Uint8Array slice semantics, not Buffer's shared views.
  // Give each parser its own copy and never expose the original upload to mutation.
  const extraction = await extractText(isPdf ? { ...input, buffer: new Uint8Array(input.buffer) } : input);
  if (!isPdf) return extraction;
  let pdfReadingStructure = null;
  try {
    pdfReadingStructure = await extractStructure(new Uint8Array(input.buffer));
  } catch {
    // Layout failure must not prevent saving the original or starting existing OCR.
  }
  return {
    ...extraction,
    pdfReadingStructure,
    pdfFidelity: createPdfFidelityReport(pdfReadingStructure, { text: extraction.text, extractionStatus: extraction.status }),
  };
}
