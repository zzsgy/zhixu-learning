const typeLabels = { document: "文档", article: "网页文章", paper: "论文" };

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
  return String(value || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

function setControlValue(control, value) {
  try {
    control.value = String(value);
  } catch {
    control.setAttribute("value", String(value));
  }
}

/** 挂载独立笔记库；阅读侧栏和这里始终读取同一份 reading_states 数据。 */
export function mountNotesCenter({ document: doc, request, notify, openSource }) {
  const view = doc.defaultView || globalThis.window;
  const dom = {
    total: doc.querySelector("#notes-total"),
    pending: doc.querySelector("#notes-pending"),
    latest: doc.querySelector("#notes-latest"),
    organized: doc.querySelector("#notes-organized"),
    resultStatus: doc.querySelector("#notes-result-status"),
    search: doc.querySelector("#notes-search"),
    typeFilter: doc.querySelector("#notes-type-filter"),
    list: doc.querySelector("#notes-list"),
    empty: doc.querySelector("#notes-empty"),
    organizeNow: doc.querySelector("#notes-organize-now"),
    scheduleForm: doc.querySelector("#notes-schedule-form"),
    scheduleEnabled: doc.querySelector("#notes-schedule-enabled"),
    scheduleFrequency: doc.querySelector("#notes-schedule-frequency"),
    scheduleWeekday: doc.querySelector("#notes-schedule-weekday"),
    scheduleWeekdayField: doc.querySelector("#notes-schedule-weekday-field"),
    scheduleTime: doc.querySelector("#notes-schedule-time"),
    nextRun: doc.querySelector("#notes-next-run"),
    digests: doc.querySelector("#notes-digests"),
    digestCount: doc.querySelector("#notes-digest-count"),
  };
  if (!dom.list || !dom.scheduleForm) return { load: async () => {} };

  let requestSequence = 0;
  let searchTimer = 0;

  function updateScheduleControls() {
    const enabled = dom.scheduleEnabled.checked;
    dom.scheduleFrequency.disabled = !enabled;
    dom.scheduleWeekday.disabled = !enabled;
    dom.scheduleTime.disabled = !enabled;
    dom.scheduleWeekdayField.hidden = dom.scheduleFrequency.value !== "weekly";
  }

  function renderSummary(summary) {
    dom.total.textContent = String(summary.noteCount || 0);
    dom.pending.textContent = String(summary.pendingCount || 0);
    dom.latest.textContent = summary.latestNoteAt ? formatDateTime(summary.latestNoteAt) : "暂无";
    dom.organized.textContent = summary.lastOrganizedAt ? formatDateTime(summary.lastOrganizedAt) : "尚未整理";
  }

  function openTarget(item) {
    openSource(item.targetType, item.targetId);
  }

  function renderNotes(notes, total) {
    dom.list.replaceChildren();
    dom.empty.hidden = notes.length > 0;
    dom.resultStatus.textContent = `找到 ${total} 条笔记`;
    for (const note of notes) {
      const card = createElement(doc, "article", "notes-card");
      const main = createElement(doc, "div", "notes-card-main");
      const meta = createElement(doc, "div", "notes-card-meta");
      meta.append(
        createElement(doc, "span", "notes-type", typeLabels[note.targetType] || "资料"),
        createElement(doc, "span", "", note.category || "未分类"),
        createElement(doc, "span", "", `更新于 ${formatDateTime(note.updatedAt)}`),
      );
      if (note.annotationCount) meta.append(createElement(doc, "span", "", `${note.annotationCount} 条高亮/批注`));
      main.append(meta, createElement(doc, "h4", "", note.title || "未命名资料"));
      main.append(createElement(doc, "p", "notes-card-excerpt", compactNote(note.noteText)));
      const actions = createElement(doc, "div", "notes-card-actions");
      const openButton = createElement(doc, "button", "notes-open-source", "继续阅读");
      openButton.type = "button";
      openButton.addEventListener("click", () => openTarget(note));
      actions.append(openButton);
      card.append(main, actions);
      dom.list.append(card);
    }
  }

  function appendDigestGroup(parent, title, points) {
    if (!Array.isArray(points) || !points.length) return;
    const group = createElement(doc, "section", "notes-digest-group");
    group.append(createElement(doc, "h5", "", title));
    const list = doc.createElement("ul");
    for (const point of points.slice(0, 8)) {
      const item = doc.createElement("li");
      const button = createElement(doc, "button", "", point.text || "");
      button.type = "button";
      button.title = `来自：${point.title || "未命名资料"}`;
      button.addEventListener("click", () => openTarget(point));
      item.append(button);
      list.append(item);
    }
    group.append(list);
    parent.append(group);
  }

  function renderDigests(digests) {
    dom.digests.replaceChildren();
    dom.digestCount.textContent = `${digests.length} 份`;
    if (!digests.length) {
      dom.digests.append(createElement(doc, "p", "notes-digest-empty", "还没有整理记录。可以点击“立即整理新笔记”，或等待计划时间自动生成。"));
      return;
    }
    digests.forEach((entry, index) => {
      const details = createElement(doc, "details", "notes-digest");
      details.open = index === 0;
      const summary = doc.createElement("summary");
      summary.append(
        createElement(doc, "strong", "", entry.digest?.title || "笔记整理"),
        createElement(doc, "small", "", `${entry.noteCount} 条笔记 · ${formatDateTime(entry.createdAt)}`),
      );
      const body = createElement(doc, "div", "notes-digest-body");
      body.append(createElement(doc, "p", "notes-digest-overview", entry.digest?.overview || ""));
      if (entry.digest?.themes?.length) {
        const themes = createElement(doc, "div", "notes-theme-list");
        for (const theme of entry.digest.themes) themes.append(createElement(doc, "span", "", `${theme.name} ${theme.count}`));
        body.append(themes);
      }
      appendDigestGroup(body, "重点", entry.digest?.keyPoints);
      appendDigestGroup(body, "待澄清的问题", entry.digest?.questions);
      appendDigestGroup(body, "下一步行动", entry.digest?.actions);
      details.append(summary, body);
      dom.digests.append(details);
    });
  }

  function renderSettings(settings) {
    dom.scheduleEnabled.checked = Boolean(settings.enabled);
    setControlValue(dom.scheduleFrequency, settings.frequency === "daily" ? "daily" : "weekly");
    setControlValue(dom.scheduleWeekday, String(Number(settings.weekday) || 0));
    setControlValue(dom.scheduleTime, settings.time || "21:00");
    dom.nextRun.textContent = settings.enabled && settings.nextRunAt
      ? `下次整理：${formatDateTime(settings.nextRunAt)}`
      : "自动整理已关闭；仍可随时手动整理。";
    updateScheduleControls();
  }

  async function load() {
    const sequence = ++requestSequence;
    dom.resultStatus.textContent = "正在读取…";
    const query = new URLSearchParams();
    if (dom.search.value.trim()) query.set("query", dom.search.value.trim());
    if (dom.typeFilter.value) query.set("targetType", dom.typeFilter.value);
    const payload = await request(`/api/notes?${query.toString()}`);
    if (sequence !== requestSequence) return;
    renderSummary(payload.summary || {});
    renderNotes(payload.notes || [], Number(payload.total) || 0);
    renderSettings(payload.settings || {});
    renderDigests(payload.digests || []);
  }

  dom.search.addEventListener("input", () => {
    view.clearTimeout(searchTimer);
    searchTimer = view.setTimeout(() => void load().catch((error) => notify(error.message)), 250);
  });
  dom.typeFilter.addEventListener("change", () => void load().catch((error) => notify(error.message)));
  dom.scheduleEnabled.addEventListener("change", updateScheduleControls);
  dom.scheduleFrequency.addEventListener("change", updateScheduleControls);
  dom.scheduleForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const submit = dom.scheduleForm.querySelector("button[type='submit']");
    submit.disabled = true;
    void request("/api/notes/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: dom.scheduleEnabled.checked,
        frequency: dom.scheduleFrequency.value,
        weekday: Number(dom.scheduleWeekday.value),
        time: dom.scheduleTime.value,
      }),
    }).then((payload) => {
      renderSettings(payload.settings || {});
      notify("笔记整理计划已保存。");
    }).catch((error) => notify(error.message)).finally(() => { submit.disabled = false; });
  });
  dom.organizeNow.addEventListener("click", () => {
    dom.organizeNow.disabled = true;
    dom.organizeNow.textContent = "正在整理…";
    void request("/api/notes/organize", { method: "POST" })
      .then((payload) => { notify(payload.message || "整理完成。"); return load(); })
      .catch((error) => notify(error.message))
      .finally(() => { dom.organizeNow.disabled = false; dom.organizeNow.textContent = "立即整理新笔记"; });
  });

  updateScheduleControls();
  return { load };
}
