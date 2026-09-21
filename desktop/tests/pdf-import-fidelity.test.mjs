import assert from "node:assert/strict";
import test from "node:test";
import { createPdfFidelityReport, extractImportWithPdfFidelity } from "../lib/pdf-import-fidelity.mjs";
import { createPdfFidelityFixture } from "./helpers/pdf-fidelity-fixture.mjs";

const goodText = "This is normal readable content that must stay complete in the search index. ".repeat(3);
const layout = () => ({ pageWidth: 612, pageHeight: 792, structuredText: { body: [{ text: goodText, sourceStyle: true }] } });

test("PDF 上传无需开关即运行源版面解析并保留完整索引文本", async () => {
  let count = 0;
  const source = { pageLayouts: { 1: layout() } };
  const result = await extractImportWithPdfFidelity({ originalName: "BOOK.PDF", buffer: Buffer.from("fixture") }, {
    extractText: async () => ({ text: goodText, status: "complete" }),
    extractStructure: async () => { count++; return source; },
  });
  assert.equal(count, 1);
  assert.equal(result.text, goodText);
  assert.equal(result.pdfReadingStructure, source);
  assert.equal(result.pdfFidelity.status, "checked");
  assert.equal(result.pdfFidelity.visualReview, "not-performed");
  assert.equal(result.pdfFidelity.fontPolicy, "shared-reading-theme");
});

test("普通文档不进入 PDF 工作流", async () => {
  const result = await extractImportWithPdfFidelity({ originalName: "note.md" }, {
    extractText: async () => ({ text: goodText, status: "complete" }),
    extractStructure: async () => { throw new Error("must not run"); },
  });
  assert.equal(result.pdfFidelity, undefined);
  assert.equal(result.text, goodText);
});

test("源版面失败保留文字和原件导入资格，不虚报检查成功", async () => {
  const result = await extractImportWithPdfFidelity({ originalName: "bad.pdf" }, {
    extractText: async () => ({ text: goodText, status: "complete" }),
    extractStructure: async () => { throw new Error("layout unavailable"); },
  });
  assert.equal(result.text, goodText);
  assert.equal(result.status, "complete");
  assert.equal(result.pdfReadingStructure, null);
  assert.equal(result.pdfFidelity.status, "source-only");
});

test("空文字、源区域异常和丢失面板身份触发人工复核，诊断有上限", () => {
  const page = layout();
  page.sourceLayoutWarning = "operators unavailable";
  page.structuredText.body[0].sourceBlock = "missing";
  page.mathRegions = [{ x: 0, y: 10, width: 700, height: 40 }];
  const report = createPdfFidelityReport({ pageLayouts: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, page])) }, { text: "" });
  assert.equal(report.needsOcr, true);
  assert.equal(report.status, "needs-review");
  assert.equal(report.findings.length, 40);
  assert.ok(report.findingCount > 40);
  assert.ok(report.findings.some(f => f.code === "orphan-source-panel"));
  assert.ok(report.findings.some(f => f.code === "invalid-region-geometry"));
});

test("真实 PDF 二进制经上传解析保留正文及源代码面板", async () => {
  const buffer = createPdfFidelityFixture();
  const original = Buffer.from(buffer);
  const result = await extractImportWithPdfFidelity({ originalName: "test.pdf", mimeType: "application/pdf", buffer });
  assert.deepEqual(buffer, original);
  assert.equal(result.status, "complete");
  assert.equal(result.pdfFidelity.status, "checked");
  assert.equal(result.pdfFidelity.stats.pages, 1);
  assert.ok(result.pdfFidelity.stats.sourcePanels >= 1);
  assert.match(result.text, /refund policy stays inside/);
  assert.doesNotMatch(result.text, /ZHIXU_PDF_/);
  const lines = result.pdfReadingStructure.pageLayouts[1].structuredText.body;
  assert.ok(lines.find(line => line.text.includes("# results")).sourceBlock);
  assert.ok(!lines.find(line => line.text.includes("Ordinary paragraph")).sourceBlock);
});

test("真实空白 PDF 进入 OCR 复核而非虚报保真完成", async () => {
  const result = await extractImportWithPdfFidelity({ originalName: "blank.pdf", buffer: createPdfFidelityFixture({ blank: true }) });
  assert.equal(result.pdfFidelity.needsOcr, true);
  assert.equal(result.pdfFidelity.status, "needs-review");
});
