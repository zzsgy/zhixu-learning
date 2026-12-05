import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseHTML } from "linkedom";
import {
  assertArticleTranslationStructure,
  hasAllArticleStructures,
  readMarkdownDiagrams,
  restoreArticleDiagrams,
  restoreArticleTranslationTableSpans,
} from "../lib/article-structure.mjs";
import { safeDiagramSource } from "../public/article-diagrams.js";

const testDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "zhixu-structure-test-"));
process.env.ZHIXU_DATA_DIR = testDirectory;
process.env.ZHIXU_ENV_FILE = path.join(testDirectory, "no-private-env");
process.env.ZHIXU_DISABLE_CODEX_WORKER = "1";
const { parseAndClassifyArticleSource, sanitizeArticleHtml } = await import("../lib/article-parser.mjs");
const { prepareArticleTranslationMedia, restoreArticleTranslationMedia } = await import("../lib/codex-article-translator.mjs");
test.after(async () => {
  (await import("../lib/database.mjs")).closeDatabase();
  fs.rmSync(testDirectory, { recursive: true, force: true });
});

const url = new URL("https://example.com/docs/retrieval");
const prose = "Technical retrieval documentation, with code and evidence. ".repeat(12);
const fixture = (body, links = "") => `<html><head><title>Retrieval</title>${links}</head><body><nav><pre>UNRELATED</pre></nav><main><div class="mdx-content"><h2>Retrieval pipeline</h2><span>${prose}</span>${body}</div></main></body></html>`;
const parse = (text, options = {}) => parseAndClassifyArticleSource({ text, finalUrl: url, contentType: "text/html" }, { classify: false, ...options });

test("technical docs retain scroll-wrapped and folded code, images, table and order", async () => {
  const code = 'if x < 3:\n    print("hello")\n';
  const html = fixture(`<div class="overflow-y-hidden scroll-area"><pre><code>${code.replace('<', '&lt;')}</code></pre></div><details><summary>Extended example</summary><pre>second_example()</pre></details><img src="/diagram.png" alt="Diagram"><table><tr><th colspan="2">Architecture</th></tr><tr><td>A</td><td>B</td></tr></table><script>alert(1)</script>`);
  const result = await parse(html);
  const { document } = parseHTML(result.contentHtml);
  assert.deepEqual([...document.querySelectorAll("pre")].map((n) => n.textContent), [code, "second_example()"]);
  assert.equal(document.querySelectorAll("table").length, 1);
  assert.equal(document.querySelector("th").getAttribute("colspan"), "2");
  assert.equal(document.querySelectorAll("img").length, 1);
  assert.doesNotMatch(result.contentHtml, /UNRELATED|alert\(1\)|<script/);
  assert.ok(result.contentHtml.indexOf("hello") < result.contentHtml.indexOf("second_example"));
  assert.match(result.contentHtml, /<p>Technical retrieval/);
});

test("technical headings retain hierarchy despite anchor icons and layout wrappers", async () => {
  const result = await parse(fixture('<h3><a href="#example"><svg aria-hidden="true"></svg></a><div>Example</div></h3><pre>run()</pre>'));
  assert.match(result.contentHtml, /<h3>Example<\/h3>/);
});

test("ordinary article falls back to scoped body when readability deletes a code block", async () => {
  const result = await parse(`<article><h2>Example</h2><p>${prose}</p><div class="hidden-scroll"><pre>retained()</pre></div></article>`);
  assert.match(result.contentHtml, /<pre>retained\(\)<\/pre>/);
});

test("restore diagrams only from same-origin advertised Markdown with matching positions", async () => {
  const result = await parse(fixture('<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>', '<link rel="alternate" type="text/markdown" href="/docs/retrieval.md">'), {
    fetchSource: async (address) => {
      assert.equal(address, "https://example.com/docs/retrieval.md");
      return { finalUrl: new URL(address), contentType: "text/markdown", text: "## Retrieval pipeline\n```mermaid\ngraph LR\n A-->B\n```" };
    },
  });
  assert.match(result.contentHtml, /data-zhixu-diagram="mermaid"/);
  assert.match(result.contentText, /A-->B/);
});

test("missing or mismatched dynamic diagrams fail clearly, not silently", async () => {
  const placeholder = '<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>';
  await assert.rejects(parse(fixture(placeholder)), /动态图/);
  await assert.rejects(parse(fixture(placeholder, '<link rel="alternate" type="text/markdown" href="https://other.example/file.md">')), /同源/);
  await assert.rejects(parse(fixture(placeholder, '<link rel="alternate" type="text/markdown" href="/docs.md">'), {
    fetchSource: async () => ({ finalUrl: url, contentType: "text/markdown", text: "## Wrong section\n```mermaid\ngraph LR\nA-->B\n```" }),
  }), /章节位置/);
  await assert.rejects(parse(fixture(placeholder, '<link rel="alternate" type="text/markdown" href="/docs.md">'), {
    fetchSource: async () => ({ finalUrl: new URL('https://other.example/md'), contentType: "text/markdown", text: "" }),
  }), /非预期/);
});

test("external page title supplies only the introductory diagram context", async () => {
  const placeholder = '<template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template>';
  const body = `<div class="mdx-content"><p>${prose}</p>${placeholder}<h2>Forked subagents</h2>${placeholder}</div>`;
  const markdown = '# Subagents\n```mermaid\ngraph LR\nA-->B\n```\n## Forked subagents\n```mermaid\ngraph LR\nC-->D\n```';
  const page = (before, after = "") => `<html><head><link rel="alternate" type="text/markdown" href="/docs.md"></head><body><main>${before}${body}${after}</main></body></html>`;
  const options = { fetchSource: async () => ({ finalUrl: url, contentType: "text/markdown", text: markdown }) };
  const result = await parse(page('<nav><h1>Navigation</h1></nav><header><h1>Subagents</h1></header>'), options);
  const diagrams = [...parseHTML(result.contentHtml).document.querySelectorAll('[data-zhixu-diagram="mermaid"]')];
  assert.deepEqual(diagrams.map((node) => node.textContent), ['graph LR\nA-->B', 'graph LR\nC-->D']);
  for (const html of [page(''), page('<h1>Wrong title</h1>'), page('<h1>Subagents</h1><h1>Other article</h1>'), page('', '<h1>Subagents</h1>'), page('<nav><h1>Subagents</h1></nav>')]) {
    await assert.rejects(parse(html, options), /章节位置/);
  }
  await assert.rejects(parse(page('<h1>Subagents</h1>').replace('<h2>Forked subagents</h2>', '<h2>Wrong section</h2>'), options), /章节位置/);
  await assert.rejects(parse(page('<h1>Subagents</h1>').replace(placeholder, ''), options), /数量或章节位置/);
});

test("fenced-code examples do not become diagrams; repeated structures cannot mask omissions", () => {
  assert.equal(readMarkdownDiagrams("````text\n```mermaid\ngraph LR\n```\n````").length, 0);
  assert.throws(() => readMarkdownDiagrams("```mermaid\ngraph LR"), /不完整/);
  assert.equal(hasAllArticleStructures("<pre>a</pre><pre>a</pre>", "<pre>a</pre>"), false);
  assert.equal(hasAllArticleStructures("<pre>a</pre>", "<pre>b</pre>"), false);
});

test("Mermaid and code are restored byte-for-byte through translation markers", () => {
  const html = '<p>Explanation</p><pre>print("你好")\n  x = 1</pre><pre data-zhixu-diagram="mermaid">graph LR\nA--&gt;B</pre>';
  const prepared = prepareArticleTranslationMedia(html);
  assert.equal(prepared.media.length, 2);
  assert.doesNotMatch(prepared.html, /print|graph LR/);
  const restored = restoreArticleTranslationMedia(prepared.html, prepared.media, prepared.formulas);
  assert.equal(restored.replace(/<p>(<pre[\s\S]*?<\/pre>)<\/p>/g, "$1"), html);
  assert.throws(() => restoreArticleTranslationMedia("<p>missing</p>", prepared.media), /锚点/);
  assert.match(sanitizeArticleHtml(restored, url).html, /data-zhixu-diagram="mermaid"/);
});

test("rendering strips source configuration, callbacks and styles; oversized diagrams fail closed", () => {
  const source = '---\nconfig:\n securityLevel: loose\n---\n%%{init: {"securityLevel":"loose"}}%%\ngraph LR\nA-->B\nclick A evil\nclassDef foo fill:red\nstyle A fill:red';
  assert.equal(safeDiagramSource(source), 'graph LR\nA-->B');
  assert.throws(() => safeDiagramSource("x".repeat(30_001)), /过大/);
});

test("already-present Mermaid source is normalized without network access", async () => {
  const { document } = parseHTML(fixture('<pre class="mermaid">graph LR\nA-->B</pre>'));
  await restoreArticleDiagrams(document, url, () => { throw new Error("unexpected fetch"); });
  assert.equal(document.querySelectorAll('pre[data-zhixu-diagram="mermaid"]').length, 1);
});

test("translation gate rejects missing code, changed indentation and truncated tables", () => {
  assert.throws(() => assertArticleTranslationStructure('<pre>  x()</pre>', '<pre>x()</pre>'), /pre/);
  assert.throws(() => assertArticleTranslationStructure('<pre>x()</pre>', '<p>省略</p>'), /pre/);
  assert.throws(() => assertArticleTranslationStructure('<table><tr><td>A</td><td>B</td></tr></table>', '<table><tr><td>甲</td></tr></table>'), /table/);
  assert.doesNotThrow(() => assertArticleTranslationStructure('<table><tr><td>A</td></tr></table>', '<table><tr><td>甲</td></tr></table>'));
});

test("translation restores source table spans only when rows and cells still match", () => {
  const source = '<table><thead><tr><th colspan="2">Result</th></tr></thead><tbody><tr><td>A</td><td rowspan="2">(2)</td></tr><tr><td>B</td></tr></tbody></table>';
  const translated = '<table><thead><tr><th colspan="3">结果</th></tr></thead><tbody><tr><td>甲</td><td>(2)</td></tr><tr><td>乙</td></tr></tbody></table>';
  const restored = restoreArticleTranslationTableSpans(source, translated);
  assert.match(restored, /<th colspan="2">结果<\/th>/);
  assert.match(restored, /<td rowspan="2">\(2\)<\/td>/);
  assert.doesNotThrow(() => assertArticleTranslationStructure(source, restored));
  assert.throws(
    () => restoreArticleTranslationTableSpans(source, '<table><tr><td>只有一个单元格</td></tr></table>'),
    /table 结构/,
  );
});
