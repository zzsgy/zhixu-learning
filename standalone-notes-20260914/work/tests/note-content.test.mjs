import assert from "node:assert/strict";
import test from "node:test";
import JSZip from "jszip";
import { normalizeStandaloneNoteContent, sanitizeWordNoteHtml } from "../lib/note-content.mjs";
import { createWordNoteDocument } from "../lib/note-docx.mjs";

test("Word 笔记服务端清洗危险 HTML 并保留基础语义格式", () => {
  const html = sanitizeWordNoteHtml('<h2 onclick="alert(1)">标题</h2><p><strong>重点</strong><img src=x onerror=alert(1)></p><script>alert(1)</script>');
  assert.match(html, /<h2>标题<\/h2>/);
  assert.match(html, /<strong>重点<\/strong>/);
  assert.doesNotMatch(html, /onclick|onerror|<img|<script/i);
  const normalized = normalizeStandaloneNoteContent("word", { contentData: { html } });
  assert.match(normalized.contentText, /标题/);
  assert.match(normalized.contentText, /重点/);
  assert.doesNotMatch(normalized.contentText, /alert/);
});

test("Word 笔记导出标准 docx 容器", async () => {
  const buffer = await createWordNoteDocument({ title: "本地周报", html: "<h2>进展</h2><p><strong>完成</strong>导出。</p>" });
  assert.equal(buffer.subarray(0, 2).toString("ascii"), "PK");
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("word/document.xml").async("string");
  assert.match(xml, /本地周报/);
  assert.match(xml, /完成/);
});
