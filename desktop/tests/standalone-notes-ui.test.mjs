import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parseHTML } from "linkedom";
import { applyMarkdownAction, mountNotesCenter } from "../public/notes-center.js";

test("Markdown 编辑器提供可操作工具栏且不再提供思维导图", () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const noteRouteSource = fs.readFileSync(
    path.resolve(import.meta.dirname, "../lib/http/routes/note-routes.mjs"),
    "utf8",
  );
  const { document } = parseHTML(html);
  const actions = new Set(
    [...document.querySelectorAll("#notes-markdown-toolbar [data-markdown-action]")]
      .map((button) => button.dataset.markdownAction),
  );
  assert.deepEqual(actions, new Set([
    "heading", "bold", "italic", "bullet", "ordered", "quote", "inline-code", "code-block", "link",
  ]));
  assert.equal(document.querySelector('[data-create-note="mindmap"]'), null);
  assert.equal(document.querySelector('#notes-type-filter option[value="mindmap"]'), null);
  assert.equal(document.querySelector("#notes-mindmap-workspace"), null);
  assert.match(noteRouteSource, /!\["markdown", "text", "word"\]\.includes\(noteType\)/);
  assert.match(noteRouteSource, /sendJson\(response, 400, \{ message: "不支持这种笔记类型。" \}\)/);
});

test("独立笔记冲突不关闭编辑器、不丢草稿，用户可以另存且不覆盖服务器原笔记", async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const { document, window } = parseHTML(html);
  const original = { id: "original", noteType: "text", title: "测试", contentText: "原文", updatedAt: "old" };
  const requests = [];
  const notifications = [];
  const center = mountNotesCenter({ document, notify: (message) => notifications.push(message), openSource() {},
    request: async (url, options = {}) => {
      requests.push({ url, options });
      if (url === "/api/notes/original" && !options.method) return { note: original };
      if (url === "/api/notes/original" && options.method === "PATCH") {
        assert.equal(JSON.parse(options.body).expectedUpdatedAt, "old");
        throw Object.assign(new Error("另一端已修改"), { status: 409, payload: { current: { ...original, contentText: "服务器新内容", updatedAt: "new" } } });
      }
      if (url === "/api/notes" && options.method === "POST") return { note: { ...original, id: "copy", updatedAt: "copy-0" } };
      if (url === "/api/notes/copy" && options.method === "PATCH") {
        const payload = JSON.parse(options.body);
        assert.equal(payload.expectedUpdatedAt, "copy-0");
        return { note: { ...original, ...payload, id: "copy", updatedAt: "copy-1" } };
      }
      throw new Error(`unexpected ${url}`);
    } });
  await center.openStandalone("original");
  const editor = document.querySelector("#notes-plain-editor");
  editor.value = "电脑 B 的未保存草稿";
  editor.dispatchEvent(new window.Event("input"));
  document.querySelector("#notes-save").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(document.querySelector("#notes-editor").hidden, false);
  assert.equal(editor.value, "电脑 B 的未保存草稿");
  assert.match(document.querySelector("#notes-save-status").textContent, /冲突/);
  assert.match(document.querySelector("#notes-conflict-server").textContent, /服务器新内容/);
  assert.equal(document.querySelector("#notes-conflict-actions").hidden, false);
  editor.value += "，继续修改"; editor.dispatchEvent(new window.Event("input"));
  document.querySelector("#notes-conflict-copy").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(document.querySelector("#notes-conflict-actions").hidden, true);
  assert.match(editor.value, /继续修改/);
  assert.equal(requests.filter((item) => item.url === "/api/notes/original" && item.options.method === "PATCH").length, 1);
  assert.match(notifications.at(-1), /另存/);
});

test("Markdown 工具动作包裹选区并把空光标放在继续输入的位置", () => {
  const bold = applyMarkdownAction("前后", 1, 1, "bold");
  assert.equal(bold.value, "前****后");
  assert.deepEqual([bold.selectionStart, bold.selectionEnd], [3, 3]);
  assert.equal(
    `${bold.value.slice(0, bold.selectionStart)}重点${bold.value.slice(bold.selectionEnd)}`,
    "前**重点**后",
  );

  const selected = applyMarkdownAction("重要内容", 0, 4, "bold");
  assert.equal(selected.value, "**重要内容**");
  assert.deepEqual([selected.selectionStart, selected.selectionEnd], [2, 6]);

  const list = applyMarkdownAction("第一项\n第二项", 0, 7, "ordered");
  assert.equal(list.value, "1. 第一项\n2. 第二项");
  const quote = applyMarkdownAction("结论", 0, 0, "quote");
  assert.equal(quote.value, "> 结论");
  assert.deepEqual([quote.selectionStart, quote.selectionEnd], [2, 2]);

  const codeBlock = applyMarkdownAction("", 0, 0, "code-block");
  assert.equal(codeBlock.value, "```\n\n```");
  assert.deepEqual([codeBlock.selectionStart, codeBlock.selectionEnd], [4, 4]);
  const link = applyMarkdownAction("参考", 0, 2, "link");
  assert.equal(link.value, "[参考](https://)");
  assert.equal(link.value.slice(link.selectionStart, link.selectionEnd), "https://");
});

test("Word 工具栏提供常用段落、对齐、缩进和列表功能", () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const { document } = parseHTML(html);
  const commands = new Set(
    [...document.querySelectorAll(".notes-format-toolbar [data-rich-command]")]
      .map((button) => button.dataset.richCommand),
  );
  for (const command of [
    "formatBlock", "bold", "italic", "underline",
    "justifyLeft", "justifyCenter", "justifyRight", "justifyFull",
    "indent", "outdent", "insertUnorderedList", "insertOrderedList",
  ]) {
    assert.equal(commands.has(command), true, `缺少 ${command} 格式按钮`);
  }
  assert.equal(document.querySelectorAll(".notes-format-group").length, 5);
});

test("笔记列表提供独立只读查看页，并可从预览进入编辑或原资料", async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const css = fs.readFileSync(path.resolve(import.meta.dirname, "../public/notes-center.css"), "utf8");
  assert.doesNotMatch(css, /var\(--accent\)/, "笔记页不能引用项目中不存在的颜色变量");
  assert.match(css, /#notes-view\s*\{[^}]*--muted:\s*var\(--ink-soft\)/s, "笔记页的次要文字变量必须有真实来源");
  assert.match(css, /\.notes-card-action\s*\{[^}]*background:\s*var\(--notes-accent\)[^}]*color:\s*var\(--notes-on-accent\)/s);
  assert.match(css, /:root\[data-theme="dark"\] #notes-view\s*\{[^}]*--notes-on-accent:\s*#102420/s);
  const { document, window } = parseHTML(html);
  const standalone = {
    id: "note-preview", targetType: "standalone", targetId: "note-preview", noteType: "markdown",
    title: "向量检索笔记", category: "独立笔记", noteText: "# 结论\n**召回率**优先",
    contentText: "# 结论\n**召回率**优先", contentData: {}, updatedAt: "2026-09-14T12:00:00Z",
  };
  const reading = {
    targetType: "document", targetId: "doc-1", title: "设备说明书", category: "工作资料",
    noteText: "注意 断电后维护", noteHtml: '<blockquote>注意</blockquote><p style="font-family: SimSun"><strong>断电</strong>后维护</p><table><tr><td>步骤</td></tr></table>',
    annotationCount: 2, updatedAt: "2026-09-14T11:00:00Z",
  };
  const listing = {
    notes: [standalone, reading], total: 2, summary: {},
    settings: { enabled: false, frequency: "weekly", weekday: 0, time: "21:00" }, digests: [],
  };
  const openedSources = [];
  const request = async (url) => {
    if (url === "/api/notes/note-preview") return { note: standalone };
    return listing;
  };
  const center = mountNotesCenter({
    document, request, notify: () => {},
    openSource: (type, id) => openedSources.push([type, id]),
  });
  await center.load();

  const previewButtons = [...document.querySelectorAll(".notes-preview-button")];
  assert.equal(previewButtons.length, 2);
  assert.equal(previewButtons.every((button) => button.classList.contains("notes-card-action")), true);
  assert.equal([...document.querySelectorAll(".notes-open-source")].every((button) => button.classList.contains("notes-card-action")), true);
  assert.match(document.querySelectorAll(".notes-card-actions")[0].textContent, /未归档.*查看.*编辑/);

  previewButtons[1].click();
  assert.equal(document.querySelector("#notes-reader").hidden, false);
  assert.equal(document.querySelector("#notes-reader-title").textContent, "设备说明书");
  assert.equal(document.querySelector("#notes-reader-content strong").textContent, "断电");
  assert.equal(document.querySelector("#notes-reader-content table td").textContent, "步骤");
  assert.match(document.querySelector("#notes-reader-content p").getAttribute("style"), /SimSun/);
  assert.match(document.querySelector("#notes-reader-meta").textContent, /2 条高亮\/批注/);
  assert.equal(document.querySelector("#notes-reader-export").hidden, true);
  document.querySelector("#notes-reader-open").click();
  assert.deepEqual(openedSources, [["document", "doc-1"]]);
  assert.equal(document.querySelector("#notes-reader").hidden, true);

  previewButtons[0].click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(document.querySelector("#notes-reader-title").textContent, "向量检索笔记");
  assert.equal(document.querySelector("#notes-reader-content strong").textContent, "召回率");
  assert.equal(document.querySelector("#notes-reader-content textarea"), null);
  assert.equal(document.querySelector("#notes-reader-export").hidden, false);
  document.querySelector("#notes-reader-open").click();
  assert.equal(document.querySelector("#notes-reader").hidden, true);
  assert.equal(document.querySelector("#notes-editor").hidden, false);
});

test("笔记页可选择 Markdown、新建、编辑并在保存成功后关闭编辑器", async () => {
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
  const notifications = [];
  const center = mountNotesCenter({ document, request, notify: (message) => notifications.push(message), openSource: () => {} });
  await center.load();
  document.querySelector("#notes-create").click();
  assert.equal(document.querySelector("#notes-type-dialog").hidden, false);
  document.querySelector('[data-create-note="markdown"]').click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(document.querySelector("#notes-editor").hidden, false);
  const title = document.querySelector("#notes-editor-title");
  title.value = "RAG 实验"; title.dispatchEvent(new window.Event("input"));
  const editor = document.querySelector("#notes-plain-editor");
  editor.setSelectionRange = (start, end) => { editor.selectionStart = start; editor.selectionEnd = end; };
  editor.value = ""; editor.setSelectionRange(0, 0);
  document.querySelector('[data-markdown-action="bold"]').click();
  assert.equal(editor.value, "****");
  assert.deepEqual([editor.selectionStart, editor.selectionEnd], [2, 2]);
  editor.value = "# 检索\n**重点**与`代码`\n1. 验证召回率\n[参考](https://example.com)";
  editor.dispatchEvent(new window.Event("input"));
  const preview = document.querySelector("#notes-markdown-preview");
  assert.equal(document.querySelector("#notes-markdown-toolbar").hidden, false);
  assert.equal(preview.querySelector("strong").textContent, "重点");
  assert.equal(preview.querySelector("code").textContent, "代码");
  assert.equal(preview.querySelector("ol li").textContent, "验证召回率");
  assert.equal(preview.querySelector("a").getAttribute("href"), "https://example.com");
  document.querySelector("#notes-save").click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(saved.title, "RAG 实验");
  assert.match(saved.contentText, /召回率/);
  assert.equal(calls.some((call) => call.options.method === "PATCH"), true);
  assert.equal(document.querySelector("#notes-editor").hidden, true);
  assert.deepEqual(notifications, ["笔记已保存。"]);
});

test("笔记文件夹可筛选、新建并移动独立笔记或伴读笔记", async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, "../public/index.html"), "utf8");
  const { document, window } = parseHTML(html);
  const calls = [];
  const payload = {
    notes: [{
      id: "note-folder", targetType: "standalone", targetId: "note-folder", noteType: "markdown",
      title: "课程笔记", category: "独立笔记", noteText: "第一章", contentText: "第一章",
      contentData: {}, folderId: "folder-learning", updatedAt: "2026-09-21T12:00:00Z",
    }],
    total: 1,
    summary: { noteCount: 2, unfiledCount: 1 },
    folders: [{ id: "folder-learning", name: "学习", noteCount: 1 }],
    settings: { enabled: false, frequency: "weekly", weekday: 0, time: "21:00" },
    digests: [],
  };
  const request = async (url, options = {}) => {
    calls.push({ url, options });
    if (url === "/api/note-folder-items") return { assignment: { folderId: null } };
    if (url === "/api/note-folders") return { folder: { id: "folder-work", name: "工作", noteCount: 0 } };
    return payload;
  };
  const notices = [];
  window.prompt = () => "工作";
  const center = mountNotesCenter({ document, request, notify: (message) => notices.push(message), openSource: () => {} });
  await center.load();

  assert.equal(document.querySelectorAll(".notes-folder-filter").length, 3);
  assert.match(document.querySelector("#notes-folder-list").textContent, /全部笔记2.*未归档1.*学习1/);
  const learning = [...document.querySelectorAll(".notes-folder-filter")]
    .find((button) => button.textContent.includes("学习"));
  learning.click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(calls.some((call) => call.url.includes("folderId=folder-learning")), true);

  const select = document.querySelector(".notes-folder-select");
  select.querySelector('option[value="folder-learning"]')?.removeAttribute("selected");
  select.querySelector('option[value=""]')?.setAttribute("selected", "selected");
  select.dispatchEvent(new window.Event("change"));
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  const move = calls.find((call) => call.url === "/api/note-folder-items");
  assert.deepEqual(JSON.parse(move.options.body), { targetType: "standalone", targetId: "note-folder", folderId: null });

  document.querySelector("#notes-folder-create").click();
  await new Promise((resolve) => window.setTimeout(resolve, 0));
  assert.equal(calls.some((call) => call.url === "/api/note-folders" && call.options.method === "POST"), true);
  assert.equal(notices.includes("笔记文件夹已创建。"), true);
});
