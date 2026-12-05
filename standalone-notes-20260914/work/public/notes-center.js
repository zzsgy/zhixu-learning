const sourceTypeLabels = { document: "文档伴读", article: "网页伴读", paper: "论文伴读" };
const noteTypeLabels = { markdown: "Markdown", text: "TXT 纯文本", word: "Word", mindmap: "思维导图" };

function createElement(doc, tagName, className = "", text = "") {
  const element = doc.createElement(tagName);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
}

function compactNote(value) {
  return String(value || "").replace(/^#{1,6}\s*/gm, "").replace(/\s+/g, " ").trim();
}

function setControlValue(control, value) {
  if (!control) return;
  try { control.value = String(value); } catch { control.setAttribute("value", String(value)); }
}

function safeFileName(value) {
  return String(value || "知序笔记").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").trim() || "知序笔记";
}

function triggerDownload(doc, view, href, fileName = "") {
  const link = doc.createElement("a");
  link.href = href;
  if (fileName) link.download = fileName;
  link.hidden = true;
  doc.body.append(link);
  link.click();
  link.remove();
  if (href.startsWith("blob:")) view.setTimeout(() => view.URL.revokeObjectURL(href), 1000);
}

/** 把缩进文本解析成稳定的树，供思维导图预览和测试复用。 */
export function parseMindmapOutline(value) {
  const nodes = [];
  const stack = [];
  for (const rawLine of String(value || "").split(/\r?\n/)) {
    if (!rawLine.trim()) continue;
    const indentText = rawLine.match(/^[\t ]*/)?.[0] || "";
    const indentWidth = [...indentText].reduce((sum, character) => sum + (character === "\t" ? 2 : 1), 0);
    let depth = Math.floor(indentWidth / 2);
    if (!nodes.length) depth = 0;
    else depth = Math.min(depth, nodes.at(-1).depth + 1);
    while (stack.length > depth) stack.pop();
    const parentId = depth > 0 ? stack[depth - 1]?.id || nodes[0].id : null;
    const node = { id: `map-node-${nodes.length}`, text: rawLine.trim().slice(0, 160), depth, parentId };
    nodes.push(node);
    stack[depth] = node;
    stack.length = depth + 1;
  }
  return nodes;
}

function renderMarkdown(doc, container, value) {
  if (!container) return;
  container.replaceChildren();
  const lines = String(value || "").split(/\r?\n/);
  let list = null;
  let code = null;
  const flushList = () => { if (list) { container.append(list); list = null; } };
  const flushCode = () => { if (code) { const pre = doc.createElement("pre"); pre.append(code); container.append(pre); code = null; } };
  for (const line of lines) {
    if (/^```/.test(line)) {
      flushList();
      if (code) flushCode(); else code = doc.createElement("code");
      continue;
    }
    if (code) { code.textContent += `${code.textContent ? "\n" : ""}${line}`; continue; }
    const heading = line.match(/^(#{1,3})\s+(.+)/);
    const bullet = line.match(/^\s*[-*+]\s+(.+)/);
    const quote = line.match(/^>\s?(.+)/);
    if (heading) {
      flushList(); container.append(createElement(doc, `h${heading[1].length}`, "", heading[2]));
    } else if (bullet) {
      if (!list) list = doc.createElement("ul");
      list.append(createElement(doc, "li", "", bullet[1]));
    } else if (quote) {
      flushList(); container.append(createElement(doc, "blockquote", "", quote[1]));
    } else if (line.trim()) {
      flushList(); container.append(createElement(doc, "p", "", line));
    } else flushList();
  }
  flushList(); flushCode();
  if (!container.children.length) container.append(createElement(doc, "p", "notes-preview-placeholder", "Markdown 预览会显示在这里。"));
}

function renderMindmap(doc, svg, value) {
  if (!svg) return [];
  const nodes = parseMindmapOutline(value);
  svg.replaceChildren();
  const width = Math.max(760, 180 + Math.max(0, ...nodes.map((node) => node.depth)) * 230);
  const height = Math.max(420, 84 + Math.max(0, nodes.length - 1) * 72);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const positions = new Map(nodes.map((node, index) => [node.id, { x: 60 + node.depth * 220, y: 50 + index * 72 }]));
  for (const node of nodes) {
    if (!node.parentId) continue;
    const from = positions.get(node.parentId);
    const to = positions.get(node.id);
    const path = doc.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${from.x + 138} ${from.y + 20} C ${from.x + 180} ${from.y + 20}, ${to.x - 42} ${to.y + 20}, ${to.x} ${to.y + 20}`);
    path.setAttribute("class", "notes-map-edge"); svg.append(path);
  }
  for (const node of nodes) {
    const position = positions.get(node.id);
    const group = doc.createElementNS("http://www.w3.org/2000/svg", "g");
    group.setAttribute("transform", `translate(${position.x} ${position.y})`);
    const rect = doc.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("width", "138"); rect.setAttribute("height", "40"); rect.setAttribute("rx", "9");
    rect.setAttribute("class", node.depth === 0 ? "notes-map-root" : "notes-map-node");
    const text = doc.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", "12"); text.setAttribute("y", "25"); text.setAttribute("class", "notes-map-label");
    text.textContent = node.text.length > 16 ? `${node.text.slice(0, 16)}…` : node.text;
    group.append(rect, text); svg.append(group);
  }
  if (!nodes.length) {
    const text = doc.createElementNS("http://www.w3.org/2000/svg", "text");
    text.setAttribute("x", "50%"); text.setAttribute("y", "50%"); text.setAttribute("class", "notes-map-empty");
    text.textContent = "左侧输入主题与缩进分支"; svg.append(text);
  }
  return nodes;
}

/** 挂载统一笔记库：伴读笔记只读汇总，独立笔记可新建、编辑和导出。 */
export function mountNotesCenter({ document: doc, request, notify, openSource }) {
  const view = doc.defaultView || globalThis.window;
  const dom = {
    total: doc.querySelector("#notes-total"), pending: doc.querySelector("#notes-pending"),
    latest: doc.querySelector("#notes-latest"), organized: doc.querySelector("#notes-organized"),
    resultStatus: doc.querySelector("#notes-result-status"), search: doc.querySelector("#notes-search"),
    typeFilter: doc.querySelector("#notes-type-filter"), list: doc.querySelector("#notes-list"),
    empty: doc.querySelector("#notes-empty"), create: doc.querySelector("#notes-create"),
    organizeNow: doc.querySelector("#notes-organize-now"), scheduleForm: doc.querySelector("#notes-schedule-form"),
    scheduleEnabled: doc.querySelector("#notes-schedule-enabled"), scheduleFrequency: doc.querySelector("#notes-schedule-frequency"),
    scheduleWeekday: doc.querySelector("#notes-schedule-weekday"), scheduleWeekdayField: doc.querySelector("#notes-schedule-weekday-field"),
    scheduleTime: doc.querySelector("#notes-schedule-time"), nextRun: doc.querySelector("#notes-next-run"),
    digests: doc.querySelector("#notes-digests"), digestCount: doc.querySelector("#notes-digest-count"),
    typeDialog: doc.querySelector("#notes-type-dialog"), typeClose: doc.querySelector("#notes-type-close"),
    typeButtons: [...doc.querySelectorAll("[data-create-note]")], editor: doc.querySelector("#notes-editor"),
    editorClose: doc.querySelector("#notes-editor-close"), editorType: doc.querySelector("#notes-editor-type"),
    editorTitle: doc.querySelector("#notes-editor-title"), saveStatus: doc.querySelector("#notes-save-status"),
    save: doc.querySelector("#notes-save"), export: doc.querySelector("#notes-export"), delete: doc.querySelector("#notes-delete"),
    plainWorkspace: doc.querySelector("#notes-plain-workspace"), plainEditor: doc.querySelector("#notes-plain-editor"),
    markdownPreview: doc.querySelector("#notes-markdown-preview"), wordWorkspace: doc.querySelector("#notes-word-workspace"),
    richEditor: doc.querySelector("#notes-rich-editor"), richCommands: [...doc.querySelectorAll("[data-rich-command]")],
    mindmapWorkspace: doc.querySelector("#notes-mindmap-workspace"), mindmapEditor: doc.querySelector("#notes-mindmap-editor"),
    mindmapCanvas: doc.querySelector("#notes-mindmap-svg"),
  };
  if (!dom.list || !dom.scheduleForm) return { load: async () => {}, openStandalone: async () => {} };

  let requestSequence = 0;
  let searchTimer = 0;
  let saveTimer = 0;
  let currentNote = null;
  let editRevision = 0;
  let savedRevision = 0;
  let activeSave = Promise.resolve();

  function updateScheduleControls() {
    const enabled = dom.scheduleEnabled.checked;
    dom.scheduleFrequency.disabled = !enabled; dom.scheduleWeekday.disabled = !enabled; dom.scheduleTime.disabled = !enabled;
    dom.scheduleWeekdayField.hidden = dom.scheduleFrequency.value !== "weekly";
  }

  function renderSummary(summary) {
    dom.total.textContent = String(summary.noteCount || 0); dom.pending.textContent = String(summary.pendingCount || 0);
    dom.latest.textContent = summary.latestNoteAt ? formatDateTime(summary.latestNoteAt) : "暂无";
    dom.organized.textContent = summary.lastOrganizedAt ? formatDateTime(summary.lastOrganizedAt) : "尚未整理";
  }

  function openTarget(item) {
    if (item.targetType === "standalone") void openStandalone(item.targetId).catch((error) => notify(error.message));
    else openSource(item.targetType, item.targetId);
  }

  function renderNotes(notes, total) {
    dom.list.replaceChildren(); dom.empty.hidden = notes.length > 0; dom.resultStatus.textContent = `找到 ${total} 条笔记`;
    for (const note of notes) {
      const standalone = note.targetType === "standalone";
      const card = createElement(doc, "article", `notes-card${standalone ? " is-standalone" : ""}`);
      const main = createElement(doc, "div", "notes-card-main");
      const meta = createElement(doc, "div", "notes-card-meta");
      meta.append(
        createElement(doc, "span", "notes-type", standalone ? noteTypeLabels[note.noteType] || "独立笔记" : sourceTypeLabels[note.targetType] || "阅读笔记"),
        createElement(doc, "span", "", note.category || "未分类"), createElement(doc, "span", "", `更新于 ${formatDateTime(note.updatedAt)}`),
      );
      if (note.annotationCount) meta.append(createElement(doc, "span", "", `${note.annotationCount} 条高亮/批注`));
      main.append(meta, createElement(doc, "h4", "", note.title || "未命名笔记"));
      main.append(createElement(doc, "p", "notes-card-excerpt", compactNote(note.noteText) || (standalone ? "这条笔记还没有正文。" : "")));
      const actions = createElement(doc, "div", "notes-card-actions");
      const openButton = createElement(doc, "button", "notes-open-source", standalone ? "编辑" : "继续阅读");
      openButton.type = "button"; openButton.addEventListener("click", () => openTarget(note));
      actions.append(openButton); card.append(main, actions); dom.list.append(card);
    }
  }

  function appendDigestGroup(parent, title, points) {
    if (!Array.isArray(points) || !points.length) return;
    const group = createElement(doc, "section", "notes-digest-group"); group.append(createElement(doc, "h5", "", title));
    const list = doc.createElement("ul");
    for (const point of points.slice(0, 8)) {
      const item = doc.createElement("li"); const button = createElement(doc, "button", "", point.text || "");
      button.type = "button"; button.title = `来自：${point.title || "未命名笔记"}`;
      button.addEventListener("click", () => openTarget(point)); item.append(button); list.append(item);
    }
    group.append(list); parent.append(group);
  }

  function renderDigests(digests) {
    dom.digests.replaceChildren(); dom.digestCount.textContent = `${digests.length} 份`;
    if (!digests.length) {
      dom.digests.append(createElement(doc, "p", "notes-digest-empty", "还没有整理记录。可以点击“立即整理新笔记”，或等待计划时间自动生成。")); return;
    }
    digests.forEach((entry, index) => {
      const details = createElement(doc, "details", "notes-digest"); details.open = index === 0;
      const summary = doc.createElement("summary");
      summary.append(createElement(doc, "strong", "", entry.digest?.title || "笔记整理"), createElement(doc, "small", "", `${entry.noteCount} 条笔记 · ${formatDateTime(entry.createdAt)}`));
      const body = createElement(doc, "div", "notes-digest-body"); body.append(createElement(doc, "p", "notes-digest-overview", entry.digest?.overview || ""));
      if (entry.digest?.themes?.length) {
        const themes = createElement(doc, "div", "notes-theme-list");
        for (const theme of entry.digest.themes) themes.append(createElement(doc, "span", "", `${theme.name} ${theme.count}`));
        body.append(themes);
      }
      appendDigestGroup(body, "重点", entry.digest?.keyPoints); appendDigestGroup(body, "待澄清的问题", entry.digest?.questions); appendDigestGroup(body, "下一步行动", entry.digest?.actions);
      details.append(summary, body); dom.digests.append(details);
    });
  }

  function renderSettings(settings) {
    dom.scheduleEnabled.checked = Boolean(settings.enabled);
    setControlValue(dom.scheduleFrequency, settings.frequency === "daily" ? "daily" : "weekly");
    setControlValue(dom.scheduleWeekday, String(Number(settings.weekday) || 0)); setControlValue(dom.scheduleTime, settings.time || "21:00");
    dom.nextRun.textContent = settings.enabled && settings.nextRunAt ? `下次整理：${formatDateTime(settings.nextRunAt)}` : "自动整理已关闭；仍可随时手动整理。";
    updateScheduleControls();
  }

  async function load() {
    const sequence = ++requestSequence; dom.resultStatus.textContent = "正在读取…";
    const query = new URLSearchParams();
    if (dom.search.value.trim()) query.set("query", dom.search.value.trim());
    if (dom.typeFilter.value) query.set("targetType", dom.typeFilter.value);
    const payload = await request(`/api/notes?${query.toString()}`);
    if (sequence !== requestSequence) return;
    renderSummary(payload.summary || {}); renderNotes(payload.notes || [], Number(payload.total) || 0);
    renderSettings(payload.settings || {}); renderDigests(payload.digests || []);
  }

  function collectEditorPayload() {
    const payload = { title: dom.editorTitle.value.trim() };
    if (currentNote.noteType === "word") payload.contentData = { html: dom.richEditor.innerHTML };
    else if (currentNote.noteType === "mindmap") payload.contentText = dom.mindmapEditor.value;
    else payload.contentText = dom.plainEditor.value;
    return payload;
  }

  function markDirty() {
    if (!currentNote) return;
    editRevision += 1; dom.saveStatus.textContent = "有未保存修改"; dom.saveStatus.classList.add("is-dirty");
    view.clearTimeout(saveTimer); saveTimer = view.setTimeout(() => void saveCurrent().catch((error) => notify(error.message)), 800);
  }

  async function saveCurrent() {
    if (!currentNote || savedRevision === editRevision) return activeSave;
    const noteId = currentNote.id; const revision = editRevision; const payload = collectEditorPayload(); dom.saveStatus.textContent = "保存中…";
    activeSave = activeSave.catch(() => {}).then(() => request(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    })).then((result) => {
      if (currentNote?.id === noteId) currentNote = result.note;
      savedRevision = Math.max(savedRevision, revision);
      if (savedRevision === editRevision) { dom.saveStatus.textContent = "已保存"; dom.saveStatus.classList.remove("is-dirty"); }
      else dom.saveStatus.textContent = "有未保存修改";
      return result.note;
    });
    return activeSave;
  }

  function updateLivePreview() {
    if (!currentNote) return;
    if (currentNote.noteType === "markdown") renderMarkdown(doc, dom.markdownPreview, dom.plainEditor.value);
    if (currentNote.noteType === "mindmap") renderMindmap(doc, dom.mindmapCanvas, dom.mindmapEditor.value);
  }

  function showEditor(note) {
    currentNote = note; editRevision = 0; savedRevision = 0;
    dom.editorType.textContent = noteTypeLabels[note.noteType] || "笔记"; dom.editorTitle.value = note.title || "";
    dom.plainWorkspace.hidden = !["markdown", "text"].includes(note.noteType); dom.wordWorkspace.hidden = note.noteType !== "word"; dom.mindmapWorkspace.hidden = note.noteType !== "mindmap";
    dom.markdownPreview.hidden = note.noteType !== "markdown";
    if (["markdown", "text"].includes(note.noteType)) dom.plainEditor.value = note.contentText || "";
    if (note.noteType === "word") dom.richEditor.innerHTML = note.contentData?.html || "<p><br></p>";
    if (note.noteType === "mindmap") dom.mindmapEditor.value = note.contentText || "";
    dom.saveStatus.textContent = "已保存"; dom.saveStatus.classList.remove("is-dirty"); dom.editor.hidden = false; updateLivePreview(); dom.editorTitle.focus();
  }

  async function openStandalone(id) {
    const payload = await request(`/api/notes/${encodeURIComponent(id)}`); showEditor(payload.note);
  }

  async function closeEditor() {
    view.clearTimeout(saveTimer); await saveCurrent(); dom.editor.hidden = true; currentNote = null; await load();
  }

  function exportCurrent() {
    if (!currentNote) return;
    void saveCurrent().then(() => {
      if (currentNote.noteType === "mindmap") {
        const source = dom.mindmapCanvas.outerHTML; const blob = new view.Blob([source], { type: "image/svg+xml;charset=utf-8" });
        triggerDownload(doc, view, view.URL.createObjectURL(blob), `${safeFileName(dom.editorTitle.value)}.svg`);
      } else triggerDownload(doc, view, `/api/notes/${encodeURIComponent(currentNote.id)}/export`);
    }).catch((error) => notify(error.message));
  }

  dom.search.addEventListener("input", () => {
    view.clearTimeout(searchTimer); searchTimer = view.setTimeout(() => void load().catch((error) => notify(error.message)), 250);
  });
  dom.typeFilter.addEventListener("change", () => void load().catch((error) => notify(error.message)));
  dom.scheduleEnabled.addEventListener("change", updateScheduleControls); dom.scheduleFrequency.addEventListener("change", updateScheduleControls);
  dom.scheduleForm.addEventListener("submit", (event) => {
    event.preventDefault(); const submit = dom.scheduleForm.querySelector("button[type='submit']"); submit.disabled = true;
    void request("/api/notes/settings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: dom.scheduleEnabled.checked, frequency: dom.scheduleFrequency.value, weekday: Number(dom.scheduleWeekday.value), time: dom.scheduleTime.value }),
    }).then((payload) => { renderSettings(payload.settings || {}); notify("笔记整理计划已保存。"); })
      .catch((error) => notify(error.message)).finally(() => { submit.disabled = false; });
  });
  dom.organizeNow.addEventListener("click", () => {
    dom.organizeNow.disabled = true; dom.organizeNow.textContent = "正在整理…";
    void request("/api/notes/organize", { method: "POST" })
      .then((payload) => { notify(payload.message || "整理完成。"); return load(); })
      .catch((error) => notify(error.message)).finally(() => { dom.organizeNow.disabled = false; dom.organizeNow.textContent = "立即整理新笔记"; });
  });
  dom.create?.addEventListener("click", () => { dom.typeDialog.hidden = false; }); dom.typeClose?.addEventListener("click", () => { dom.typeDialog.hidden = true; });
  dom.typeDialog?.addEventListener("click", (event) => { if (event.target === dom.typeDialog) dom.typeDialog.hidden = true; });
  for (const button of dom.typeButtons) button.addEventListener("click", () => {
    button.disabled = true;
    void request("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ noteType: button.dataset.createNote }) })
      .then((payload) => { dom.typeDialog.hidden = true; showEditor(payload.note); })
      .catch((error) => notify(error.message)).finally(() => { button.disabled = false; });
  });
  dom.editorTitle?.addEventListener("input", markDirty);
  dom.plainEditor?.addEventListener("input", () => { markDirty(); updateLivePreview(); });
  dom.richEditor?.addEventListener("input", markDirty); dom.mindmapEditor?.addEventListener("input", () => { markDirty(); updateLivePreview(); });
  dom.save?.addEventListener("click", () => void saveCurrent().then(() => notify("笔记已保存。")).catch((error) => notify(error.message)));
  dom.editorClose?.addEventListener("click", () => void closeEditor().catch((error) => notify(error.message))); dom.export?.addEventListener("click", exportCurrent);
  dom.delete?.addEventListener("click", () => {
    if (!currentNote || !view.confirm?.("确认删除这条独立笔记？此操作不会删除任何原始资料。")) return;
    const id = currentNote.id;
    void request(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" })
      .then(() => { dom.editor.hidden = true; currentNote = null; notify("独立笔记已删除。"); return load(); }).catch((error) => notify(error.message));
  });
  for (const button of dom.richCommands) button.addEventListener("click", () => {
    dom.richEditor.focus(); doc.execCommand?.(button.dataset.richCommand, false, button.dataset.richValue || null); markDirty();
  });

  updateScheduleControls();
  return { load, openStandalone };
}
