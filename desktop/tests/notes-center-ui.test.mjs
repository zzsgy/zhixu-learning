import assert from "node:assert/strict";
import test from "node:test";
import { parseHTML } from "linkedom";
import { mountNotesCenter } from "../public/notes-center.js";

function fixture() {
  return parseHTML(`<section id="notes-view"><span id="notes-total"></span><span id="notes-pending"></span><span id="notes-latest"></span><span id="notes-organized"></span><span id="notes-result-status"></span><input id="notes-search"><select id="notes-type-filter"><option value=""></option><option value="paper"></option></select><div id="notes-list"></div><div id="notes-empty"></div><button id="notes-organize-now"></button><form id="notes-schedule-form"><input id="notes-semantic-enabled" type="checkbox"><input id="notes-schedule-enabled" type="checkbox"><select id="notes-schedule-frequency"><option value="weekly"></option><option value="daily"></option></select><label id="notes-schedule-weekday-field"><select id="notes-schedule-weekday"><option value="0"></option></select></label><input id="notes-schedule-time" type="time"><button type="submit"></button></form><p id="notes-next-run"></p><div id="notes-digests"></div><span id="notes-digest-count"></span></section>`);
}

test("笔记页安全汇总并可从笔记和整理结果返回来源", async () => {
  const { document, window } = fixture();
  const calls = [];
  const opened = [];
  const payload = {
    notes: [{ targetType: "paper", targetId: "p1", title: "HNSW", category: "检索", noteText: "<img src=x onerror=alert(1)> 核心结论", organizationSummary: "介绍分层图检索的核心结论", tags: ["向量检索", "HNSW"], organizedAt: "2026-09-14T12:30:00Z", updatedAt: "2026-09-14T12:00:00Z", annotationCount: 2 }],
    total: 1,
    summary: { noteCount: 1, pendingCount: 1, latestNoteAt: "2026-09-14T12:00:00Z" },
    settings: { semanticEnabled: true, enabled: true, frequency: "weekly", weekday: 0, time: "21:00", nextRunAt: "2026-09-20T13:00:00Z" },
    recentOrganizations: [{ targetType: "paper", targetId: "p1", title: "HNSW", folderId: null, organizationSummary: "介绍分层图检索的核心结论", tags: ["向量检索", "HNSW"], organizedAt: "2026-09-14T12:30:00Z" }],
  };
  const request = async (url, options = {}) => { calls.push({ url, options }); return url === "/api/notes/organize" ? { message: "完成" } : payload; };
  const center = mountNotesCenter({ document, request, notify: () => {}, openSource: (...args) => opened.push(args) });
  await center.load();
  assert.equal(document.querySelector("#notes-total").textContent, "1");
  assert.equal(document.querySelectorAll(".notes-card img").length, 0);
  assert.match(document.querySelector(".notes-card-excerpt").textContent, /<img/);
  assert.match(document.querySelector(".notes-card-summary").textContent, /分层图检索/);
  assert.deepEqual([...document.querySelectorAll(".notes-card-tags span")].map((node) => node.textContent), ["向量检索", "HNSW"]);
  document.querySelector(".notes-open-source").click();
  document.querySelector(".notes-organization-title").click();
  assert.deepEqual(opened, [["paper", "p1"], ["paper", "p1"]]);
  document.querySelector("#notes-schedule-frequency option[value='daily']").setAttribute("selected", "selected");
  document.querySelector("#notes-schedule-frequency").dispatchEvent(new window.Event("change"));
  assert.equal(document.querySelector("#notes-schedule-weekday-field").hidden, true);
  assert.equal(calls[0].url.startsWith("/api/notes?"), true);
});

test("勾选 Codex 授权后立即点击整理会等待授权落库", async () => {
  const { document, window } = fixture();
  const sequence = [];
  let releaseConsent;
  const consentGate = new Promise((resolve) => { releaseConsent = resolve; });
  const settings = {
    semanticEnabled: false,
    enabled: true,
    frequency: "weekly",
    weekday: 0,
    time: "21:00",
    nextRunAt: "2026-09-27T13:00:00Z",
  };
  const listing = {
    notes: [], total: 0, folders: [], recentOrganizations: [],
    summary: { noteCount: 0, pendingCount: 0 }, settings,
  };
  const request = async (url, options = {}) => {
    if (url.startsWith("/api/notes?")) return listing;
    if (url === "/api/notes/settings") {
      sequence.push("consent-start");
      assert.deepEqual(JSON.parse(options.body), { semanticEnabled: true });
      await consentGate;
      sequence.push("consent-saved");
      return { settings: { ...settings, semanticEnabled: true } };
    }
    if (url === "/api/notes/organize") {
      sequence.push("organize");
      return { message: "整理完成" };
    }
    throw new Error(`未处理的请求：${url}`);
  };
  const center = mountNotesCenter({ document, request, notify: () => {}, openSource: () => {} });
  await center.load();
  const consent = document.querySelector("#notes-semantic-enabled");
  consent.checked = true;
  consent.dispatchEvent(new window.Event("change"));
  document.querySelector("#notes-organize-now").click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sequence, ["consent-start"]);
  releaseConsent();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sequence, ["consent-start", "consent-saved", "organize"]);
});
