import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseHTML } from "linkedom";
import { mountNotesCenter, parseMindmapOutline } from "../public/notes-center.js";

test("思维导图缩进稳定生成父子节点", () => {
  const nodes = parseMindmapOutline("知识库\n  检索\n    HNSW\n  生成");
  assert.equal(nodes.length, 4);
  assert.equal(nodes[2].parentId, nodes[1].id);
  assert.equal(nodes[3].parentId, nodes[0].id);
});

test("笔记页可选择 Markdown、新建、编辑并保存", async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const { document, window } = parseHTML(html);
  const calls = [];
  let saved = { id: "note-1", targetType: "standalone", targetId: "note-1", noteType: "markdown", title: "未命名 Markdown 笔记", contentText: "# 新笔记\n\n", contentData: {}, category: "独立笔记", updatedAt: "2026-09-14T12:00:00Z" };
  const listing = { notes: [], total: 0, summary: {}, settings: { enabled: false, frequency: "weekly", weekday: 0, time: "21:00" }, digests: [] };
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    if (url === "/api/notes" && options.method === "POST") return { note: saved };
    if (url === "/api/notes/note-1" && options.method === "PATCH") {
      const body = JSON.parse(options.body);
      saved = { ...saved, ...body };
      return { note: saved };
    }
    return listing;
  };
  const center = mountNotesCenter({ document, request, notify: () => {}, openSource: () => {} });
  await center.load();
  document.querySelector("#notes-create").click();
  assert.equal(document.querySelector("#notes-type-dialog").hidden, false);
  document.querySelector('[data-create-note="markdown"]').click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(document.querySelector("#notes-editor").hidden, false);
  const title = document.querySelector("#notes-editor-title");
  title.value = "RAG 实验"; title.dispatchEvent(new window.Event("input"));
  const editor = document.querySelector("#notes-plain-editor");
  editor.value = "# 检索\n验证召回率"; editor.dispatchEvent(new window.Event("input"));
  document.querySelector("#notes-save").click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(saved.title, "RAG 实验");
  assert.match(saved.contentText, /召回率/);
  assert.equal(calls.some((call) => call.options.method === "PATCH"), true);
});
