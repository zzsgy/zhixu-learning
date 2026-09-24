/** Explicit one-article repair: prepare isolated data, translate there, then guarded atomic apply.
 * node scripts/repair-article-structure.mjs prepare <production-db> <article-id> <new-work-dir>
 * node scripts/repair-article-structure.mjs translate <work-dir>
 * node scripts/repair-article-structure.mjs apply <work-dir>
 */
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { DatabaseSync, backup } from "node:sqlite";
import { parseHTML } from "linkedom";
import { assertArticleTranslationStructure } from "../lib/article-structure.mjs";

const [mode, ...args] = process.argv.slice(2);
const work = path.resolve(mode === "prepare" ? args[2] : args[0]);
process.env.ZHIXU_ENV_FILE = path.join(work, "no-private-env");
process.env.ZHIXU_DATA_DIR = path.join(work, "data");
process.env.DEEPSEEK_API_KEY = "";
const json = (name) => JSON.parse(fs.readFileSync(path.join(work, name), "utf8"));
const write = (name, value) => fs.writeFileSync(path.join(work, name), JSON.stringify(value, null, 2), { flag: "wx" });
const hash = (value) => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const counts = (html) => {
  const { document } = parseHTML(`<main>${html}</main>`);
  return { code: document.querySelectorAll("pre:not([data-zhixu-diagram])").length, diagrams: document.querySelectorAll('[data-zhixu-diagram="mermaid"]').length, tables: document.querySelectorAll("table").length, images: document.querySelectorAll("img").length };
};

if (mode === "prepare") {
  const production = path.resolve(args[0]);
  assert.equal(fs.existsSync(work), false, "work directory already exists");
  const db = new DatabaseSync(production, { readOnly: true });
  const old = db.prepare("SELECT * FROM articles WHERE id = ?").get(args[1]);
  assert.ok(old, "article not found");
  assert.ok(!["processing", "pending"].includes(old.translation_status), "article translation is active");
  fs.mkdirSync(work, { recursive: true });
  write("before.json", old);
  write("manifest.json", { production, id: old.id, beforeHash: hash(old), createdAt: new Date().toISOString() });
  db.close();
  const { fetchPublicSource, parseAndClassifyArticleSource } = await import("../lib/article-parser.mjs");
  const source = await parseAndClassifyArticleSource(await fetchPublicSource(old.url), { classify: false });
  assert.equal(source.url, old.url, "unexpected redirect: review before repairing");
  write("source.json", source);
  const store = await import("../lib/database.mjs");
  store.saveArticle({ ...source, id: old.id, createdAt: old.created_at, updatedAt: new Date().toISOString(), category: old.category, categorySource: old.category_source, categoryConfidence: old.category_confidence });
  store.closeDatabase();
  console.log(JSON.stringify({ work, before: counts(old.content_html), after: counts(source.contentHtml) }));
} else if (mode === "translate") {
  const manifest = json("manifest.json");
  const store = await import("../lib/database.mjs");
  store.requestArticleTranslation(manifest.id);
  const worker = await import("../lib/codex-article-translator.mjs");
  await worker.triggerCodexArticleTranslationWorker();
  const article = store.getArticleById(manifest.id);
  assert.equal(article.translationStatus, "ready", article.translationError || JSON.stringify(worker.getCodexArticleTranslationWorkerStatus()));
  assertArticleTranslationStructure(article.contentHtml, article.translatedHtml);
  write("repaired.json", article);
  console.log(JSON.stringify({ status: "ready", original: counts(article.contentHtml), translation: counts(article.translatedHtml) }));
  store.closeDatabase();
} else if (mode === "apply") {
  const manifest = json("manifest.json");
  const original = json("before.json");
  const repaired = json("repaired.json");
  assert.equal(repaired.id, manifest.id);
  assert.equal(repaired.url, original.url);
  assertArticleTranslationStructure(repaired.contentHtml, repaired.translatedHtml);
  const db = new DatabaseSync(manifest.production);
  db.exec("PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON;");
  const snapshot = path.join(work, "before-repair.sqlite");
  assert.equal(fs.existsSync(snapshot), false, "recovery snapshot already exists");
  await backup(db, snapshot);
  const check = new DatabaseSync(snapshot, { readOnly: true });
  assert.equal(check.prepare("PRAGMA quick_check").get().quick_check, "ok");
  check.close();
  db.exec("BEGIN IMMEDIATE");
  let committed = false;
  try {
    assert.equal(hash(db.prepare("SELECT * FROM articles WHERE id=?").get(manifest.id)), manifest.beforeHash, "article changed since preparation; refusing overwrite");
    const protectedTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'article_search%' AND name != 'articles'").all().map((row) => row.name);
    const fingerprints = () => Object.fromEntries(protectedTables.map((name) => [name, hash(db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all())]));
    const before = fingerprints();
    const otherArticles = hash(db.prepare("SELECT * FROM articles WHERE id != ? ORDER BY id").all(manifest.id));
    const changedAt = new Date().toISOString();
    db.prepare(`UPDATE articles SET content_html=?, content_text=?, word_count=?, translated_title=?, translated_summary=?, translated_html=?, translated_text=?, translation_status='ready', translation_source='codex', translated_at=?, translation_stage='completed', translation_progress_percent=100, translation_error='', updated_at=? WHERE id=?`).run(repaired.contentHtml, repaired.contentText, repaired.wordCount, repaired.translatedTitle, repaired.translatedSummary, repaired.translatedHtml, repaired.translatedText, changedAt, changedAt, manifest.id);
    db.prepare("DELETE FROM article_search WHERE article_id=?").run(manifest.id);
    db.prepare("INSERT INTO article_search(article_id,title,summary,category,author,content_text) VALUES(?,?,?,?,?,?)").run(manifest.id, `${original.title} ${repaired.translatedTitle}`, `${original.summary} ${repaired.translatedSummary}`, original.category, original.author || "", `${repaired.contentText}\n\n${repaired.translatedText}`);
    assert.deepEqual(fingerprints(), before, "related user data changed");
    assert.equal(hash(db.prepare("SELECT * FROM articles WHERE id != ? ORDER BY id").all(manifest.id)), otherArticles);
    const saved = db.prepare("SELECT * FROM articles WHERE id=?").get(manifest.id);
    const changedColumns = new Set(["content_html", "content_text", "word_count", "translated_title", "translated_summary", "translated_html", "translated_text", "translation_status", "translation_source", "translated_at", "translation_stage", "translation_progress_percent", "translation_error", "updated_at"]);
    for (const key of Object.keys(original)) if (!changedColumns.has(key)) assert.deepEqual(saved[key], original[key], `unexpected metadata change: ${key}`);
    assert.equal(db.prepare("PRAGMA quick_check").get().quick_check, "ok");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
    db.exec("COMMIT");
    committed = true;
    write("applied.json", { id: manifest.id, appliedAt: changedAt, snapshot, protectedTables: protectedTables.length, otherArticlesUnchanged: true, original: counts(saved.content_html), translation: counts(saved.translated_html) });
    console.log(fs.readFileSync(path.join(work, "applied.json"), "utf8"));
  } catch (error) { if (!committed) db.exec("ROLLBACK"); throw error; }
  finally { db.close(); }
} else throw new Error("Expected prepare, translate or apply");
