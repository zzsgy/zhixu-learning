/**
 * KB-03 / KB-04 regression contract draft, not a production test yet.
 * All data below are synthetic and live in SQLite :memory:.
 * Set ZHIXU_QUERY_HELPER to the proposed standalone helper before running.
 * The helper must not import lib/database.mjs or initialize production storage.
 */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { pathToFileURL } from "node:url";

const helperPath = process.env.ZHIXU_QUERY_HELPER;
const helper = helperPath ? await import(pathToFileURL(helperPath).href) : null;
const draftTest = (name, callback) => test(name, {
  skip: !helper && "Draft only: ZHIXU_QUERY_HELPER has not been supplied.",
}, callback);

function createFixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE documents (
      id TEXT PRIMARY KEY, title TEXT, display_title TEXT DEFAULT '',
      original_name TEXT DEFAULT '', category TEXT DEFAULT 'AI', summary TEXT DEFAULT '',
      extracted_text TEXT DEFAULT '', document_kind TEXT DEFAULT 'imported',
      extension TEXT DEFAULT '.md', mime_type TEXT DEFAULT 'text/markdown',
      size_bytes INTEGER DEFAULT 0, extraction_status TEXT DEFAULT 'ready',
      ocr_status TEXT DEFAULT 'not_required', created_at TEXT, updated_at TEXT
    );
    CREATE TABLE articles (
      id TEXT PRIMARY KEY, title TEXT, display_title TEXT DEFAULT '',
      summary TEXT DEFAULT '', category TEXT DEFAULT 'AI', author TEXT DEFAULT '',
      content_text TEXT DEFAULT '', content_html TEXT DEFAULT '',
      translated_title TEXT DEFAULT '', translated_summary TEXT DEFAULT '',
      translated_text TEXT DEFAULT '', translated_html TEXT DEFAULT '',
      source_type TEXT DEFAULT 'web', source_language TEXT DEFAULT 'en',
      translation_status TEXT DEFAULT 'ready', url TEXT DEFAULT 'https://example.test/',
      word_count INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
    );
    CREATE TABLE papers (
      id TEXT PRIMARY KEY, title TEXT, title_zh TEXT DEFAULT '',
      abstract TEXT DEFAULT '', abstract_zh TEXT DEFAULT '', curator_note TEXT DEFAULT '',
      category TEXT DEFAULT 'AI', source_text TEXT DEFAULT '',
      full_translation_html TEXT DEFAULT '', created_at TEXT, updated_at TEXT
    );
    CREATE TABLE reading_states (
      target_type TEXT, target_id TEXT, note_text TEXT DEFAULT '', updated_at TEXT
    );
    CREATE TABLE reading_annotations (
      id TEXT PRIMARY KEY, target_type TEXT, target_id TEXT,
      quote_text TEXT DEFAULT '', note_text TEXT DEFAULT '', updated_at TEXT
    );
    CREATE TABLE content_tags (target_type TEXT, target_id TEXT, tag_name TEXT);
    CREATE TABLE content_folders (
      target_type TEXT, target_id TEXT, folder_id TEXT, sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE favorites (target_type TEXT, target_id TEXT, created_at TEXT);
  `);
  return db;
}

function seedDocument(db, id, changes = {}) {
  const row = {
    id, title: `Document ${id}`, display_title: "", original_name: `${id}.md`,
    extracted_text: "synthetic document body", summary: "synthetic summary",
    created_at: "2026-09-12T00:00:00.000Z", updated_at: "2026-09-12T00:00:00.000Z",
    ...changes,
  };
  const names = Object.keys(row);
  db.prepare(`INSERT INTO documents (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`)
    .run(...names.map((key) => row[key]));
}

function seedArticle(db, id, changes = {}) {
  const row = {
    id, title: `Article ${id}`, content_text: "Only English text in this source.",
    translated_text: "这是可搜索的中文译文。", summary: "English summary.",
    created_at: "2026-09-12T00:00:00.000Z", updated_at: "2026-09-12T00:00:00.000Z",
    ...changes,
  };
  const names = Object.keys(row);
  db.prepare(`INSERT INTO articles (${names.join(",")}) VALUES (${names.map(() => "?").join(",")})`)
    .run(...names.map((key) => row[key]));
}

draftTest("search includes translated-only title, summary, and body without overwriting originals", () => {
  const db = createFixture();
  try {
    seedArticle(db, "translated-title", { translated_title: "标题独有检索词" });
    seedArticle(db, "translated-summary", { translated_summary: "摘要独有检索词" });
    seedArticle(db, "translated-body", { translated_text: "前文。正文独有检索词。后文。" });
    for (const [query, id] of [
      ["标题独有检索词", "translated-title"],
      ["摘要独有检索词", "translated-summary"],
      ["正文独有检索词", "translated-body"],
    ]) {
      const result = helper.searchKnowledgePage(db, { query, limit: 20, offset: 0 });
      assert.equal(result.pagination.total, 1);
      assert.equal(result.results[0].id, id);
      assert.equal(result.results[0].targetId, id);
      assert.ok(result.results[0].excerpt.includes(query));
      assert.equal(db.prepare("SELECT content_text FROM articles WHERE id=?").get(id).content_text,
        "Only English text in this source.");
    }
  } finally { db.close(); }
});

draftTest("search uses manual names and stable per-item keys for documents and articles", () => {
  const db = createFixture();
  try {
    seedDocument(db, "renamed-document", { title: "Original document", display_title: "人工名称甲" });
    seedArticle(db, "renamed-article", { title: "Original article", display_title: "人工名称乙" });
    const result = helper.searchKnowledgePage(db, { query: "人工名称", limit: 20, offset: 0 });
    assert.equal(result.pagination.total, 2);
    assert.equal(new Set(result.results.map((item) => `${item.targetType}:${item.id}`)).size, 2);
    const byId = new Map(result.results.map((item) => [item.id, item]));
    assert.equal(byId.get("renamed-document").title, "人工名称甲");
    assert.equal(byId.get("renamed-document").sourceTitle, "Original document");
    assert.equal(byId.get("renamed-article").title, "人工名称乙");
    assert.equal(byId.get("renamed-article").sourceTitle, "Original article");
  } finally { db.close(); }
});

draftTest("search pagination exposes every matching item beyond 200 with stable tie-breaking", () => {
  const db = createFixture();
  try {
    for (let index = 0; index < 237; index += 1) {
      seedDocument(db, `d-${String(index).padStart(4, "0")}`, { extracted_text: "分页回归命中词" });
    }
    const received = [];
    for (let offset = 0; offset < 237; offset += 50) {
      const page = helper.searchKnowledgePage(db, { query: "分页回归命中词", limit: 50, offset });
      assert.equal(page.pagination.total, 237);
      assert.equal(page.pagination.offset, offset);
      assert.equal(page.pagination.hasMore, offset + page.results.length < 237);
      received.push(...page.results.map((item) => item.targetId));
    }
    assert.equal(received.length, 237);
    assert.equal(new Set(received).size, 237);
  } finally { db.close(); }
});

draftTest("body, note, and annotation matches deduplicate before total and paging", () => {
  const db = createFixture();
  try {
    seedDocument(db, "shared", { extracted_text: "三处同词" });
    db.prepare("INSERT INTO reading_states VALUES (?,?,?,?)")
      .run("document", "shared", "三处同词", "2026-09-12T00:00:00.000Z");
    db.prepare("INSERT INTO reading_annotations VALUES (?,?,?,?,?,?)")
      .run("a1", "document", "shared", "三处同词", "三处同词", "2026-09-12T00:00:00.000Z");
    const page = helper.searchKnowledgePage(db, { query: "三处同词", limit: 1, offset: 0 });
    assert.equal(page.pagination.total, 1);
    assert.equal(page.results.length, 1);
    assert.equal(page.pagination.hasMore, false);
  } finally { db.close(); }
});

draftTest("LIKE treats percent, underscore, and backslash as literal user input", () => {
  const db = createFixture();
  try {
    seedDocument(db, "literal", { extracted_text: String.raw`raw 100% value_a C:\docs\manual` });
    seedDocument(db, "decoy", { extracted_text: "raw 1000 valueXa C:docsmanual" });
    for (const query of ["100%", "value_a", String.raw`C:\docs\manual`]) {
      const page = helper.searchKnowledgePage(db, { query, limit: 20, offset: 0 });
      assert.equal(page.pagination.total, 1);
      assert.equal(page.results[0].targetId, "literal");
    }
  } finally { db.close(); }
});

draftTest("folder pagination is not cut off by 1000 more-recent items in other folders", () => {
  const db = createFixture();
  try {
    seedDocument(db, "old-target", { updated_at: "2020-01-01T00:00:00.000Z" });
    db.prepare("INSERT INTO content_folders VALUES (?,?,?,?)")
      .run("document", "old-target", "stable-folder-id", 0);
    for (let index = 0; index < 1001; index += 1) seedDocument(db, `recent-${index}`);
    const page = helper.listLibraryPage(db, { folderId: "stable-folder-id", limit: 50, offset: 0 });
    assert.equal(page.pagination.total, 1);
    assert.equal(page.items[0].id, "old-target");
    assert.equal(page.items[0].folderId, "stable-folder-id");
    for (const forbidden of ["extractedText", "contentText", "contentHtml", "translatedText", "translatedHtml"]) {
      assert.equal(Object.hasOwn(page.items[0], forbidden), false);
    }
  } finally { db.close(); }
});

draftTest("folder filter uses stable IDs and keeps explicit tutorial order across types", () => {
  const db = createFixture();
  try {
    seedDocument(db, "chapter2");
    seedArticle(db, "chapter1");
    seedDocument(db, "same-name-other-folder");
    const add = db.prepare("INSERT INTO content_folders VALUES (?,?,?,?)");
    add.run("document", "chapter2", "folder-a", 2);
    add.run("article", "chapter1", "folder-a", 1);
    add.run("document", "same-name-other-folder", "folder-b", 0);
    const page = helper.listLibraryPage(db, { folderId: "folder-a", limit: 50, offset: 0 });
    assert.deepEqual(page.items.map((item) => item.id), ["chapter1", "chapter2"]);
  } finally { db.close(); }
});
