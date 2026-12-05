import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const project = 'C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const work = fs.mkdtempSync(path.join(import.meta.dirname, 'isolated-'));
process.env.ZHIXU_ENV_FILE = path.join(work, 'absent.env');
process.env.ZHIXU_DATA_DIR = work;
process.env.ZHIXU_CODEX_CLI_JS = path.join(import.meta.dirname, 'fake-codex.mjs');
process.env.ZHIXU_AUDIT_ATTEMPT_LOG = path.join(work, 'attempt.log');
process.env.ZHIXU_CODEX_USAGE_RETRY_MS = '1800000';
delete process.env.ZHIXU_DISABLE_CODEX_WORKER;

const outputs = [];
const parserCode = fs.readFileSync(path.join(project, 'lib/article-parser.mjs'), 'utf8');
const fetchFunction = parserCode.slice(
  parserCode.indexOf('export async function fetchExternalResource('),
  parserCode.indexOf('/** allowedTags'),
).replace('export ', '');
const aborted = [];
let actualRequests = 0;
const mockFetch = async (url, options) => {
  aborted.push(options.signal.aborted);
  if (options.signal.aborted) throw options.signal.reason;
  actualRequests++;
  await new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
    setTimeout(resolve, 100);
  });
  return { ok: true };
};
const fetchUnderTest = new Function('undiciFetch', 'externalRequestDispatcher', 'fetchAttemptLimit', 'wait', 'retryDelayMilliseconds', 'createExternalFetchError', `${fetchFunction}\nreturn fetchExternalResource;`)(mockFetch, {}, 3, async () => {}, [0, 0], (error) => error);
try {
  await fetchUnderTest(new URL('https://example.test/paper'), { signal: AbortSignal.timeout(20) }, 'audit');
} catch (error) {
  outputs.push({ case: 'timeout-retry', calls: aborted.length, actualRequests, signalAbortedAtAttempt: aborted, result: error.name });
}
assert.deepEqual(aborted, [false, true, true]);

const paperCode = fs.readFileSync(path.join(project, 'lib/paper-fulltext.mjs'), 'utf8');
const validateFn = paperCode.slice(paperCode.indexOf('function validatePaperPdfUrl('), paperCode.indexOf('/**\n * 下载公开论文 PDF'));
const validateUnderTest = new Function(`${validateFn}\nreturn validatePaperPdfUrl;`)();
const accepted = ['https://127.0.0.1/private.pdf', 'https://192.168.1.1/private.pdf', 'https://example.test/public.pdf'].map((url) => validateUnderTest(url).href);
outputs.push({ case: 'paper-public-url-check', accepted, note: 'No requests sent; function boundary only.' });

const db = await import(pathToFileURL(path.join(project, 'lib/database.mjs')));
const fulltext = await import(pathToFileURL(path.join(project, 'lib/paper-fulltext.mjs')));
try {
  const stranded = db.upsertImportedPaper({ externalId: 'audit:stranded', title: 'Interrupted download fixture', category: 'AI', sourceUrl: 'https://example.test/paper.pdf', pdfUrl: 'https://example.test/paper.pdf', sourceLanguage: 'en' });
  const reset = db.resetInterruptedFullPaperTranslations();
  const pending = db.listPendingFullPaperTranslations();
  outputs.push({ case: 'restart-empty-source-record', reset, status: db.getPaperById(stranded.id).fullTranslationStatus, translationQueueHasRecord: pending.some((paper) => paper.id === stranded.id), durableImportJobs: db.listImportJobs({ limit: 200 }).length });
  assert.equal(reset, 0);
  assert.equal(pending.length, 0);

  const abstract = 'Abstract only. This is a synthetic summary about an experimental method and its high level results. '.repeat(16);
  const fallback = db.upsertImportedPaper({ externalId: 'audit:abstract-fallback', title: 'Abstract fallback fixture', category: 'AI', sourceUrl: 'https://example.test/abs/1', pdfUrl: 'https://example.test/pdf/1', sourceLanguage: 'en' });
  const parsed = await fulltext.preparePaperFullText(fallback.id, {
    downloadPdf: async () => { throw new Error('Synthetic PDF download failure'); },
    parseSourcePage: async () => ({ contentHtml: `<h2>Abstract</h2><p>${abstract}</p>`, contentText: abstract }),
  });
  outputs.push({ case: 'abstract-fallback-as-fulltext', sourceCharacters: parsed.sourceText.length, sourceWords: parsed.sourceTextWordCount, extractionError: parsed.extractionError, status: parsed.fullTranslationStatus, translationQueueHasRecord: db.listPendingFullPaperTranslations().some((paper) => paper.id === fallback.id) });
  assert.equal(parsed.fullTranslationStatus, 'pending');
  assert.equal(Boolean(parsed.extractionError), false);
  db.markPaperFullTranslationFailed(fallback.id, 'Excluded from subsequent synthetic test');

  const quotaPaper = db.upsertImportedPaper({ externalId: 'audit:quota', title: 'Quota fixture', category: 'AI', sourceUrl: 'https://example.test/quota', sourceLanguage: 'en', sourceText: 'A synthetic source used only for the quota test.', sourceHtml: '<p>A synthetic source used only for the quota test.</p>' });
  const worker = await import(pathToFileURL(path.join(project, 'lib/codex-paper-translator.mjs')));
  const startedAt = Date.now();
  await worker.triggerCodexPaperTranslationWorker();
  await worker.triggerCodexPaperTranslationWorker();
  const attempts = fs.readFileSync(process.env.ZHIXU_AUDIT_ATTEMPT_LOG, 'utf8').trim().split('\n').length;
  outputs.push({ case: 'quota-cooldown-bypass', configuredDelayMs: 1800000, attempts, elapsedMs: Date.now() - startedAt, finalStatus: db.getPaperById(quotaPaper.id).fullTranslationStatus });
  assert.equal(attempts, 2);

  const now = new Date().toISOString();
  const articleIds = [1, 2].map((number) => {
    const article = db.saveArticle({ id: `audit-article-${number}`, url: `https://example.test/article-${number}`, sourceType: 'web', title: `Synthetic article ${number}`, summary: 'Synthetic summary', category: 'AI', categorySource: 'rules', categoryConfidence: 0.9, author: '', publishedAt: null, coverImageUrl: null, contentHtml: '<p>Synthetic article content for quota failure testing.</p>', contentText: 'Synthetic article content for quota failure testing.', sourceLanguage: 'en', translationStatus: 'pending', wordCount: 8, createdAt: now, updatedAt: now });
    return article.id;
  });
  const articleWorker = await import(pathToFileURL(path.join(project, 'lib/codex-article-translator.mjs')));
  await articleWorker.triggerCodexArticleTranslationWorker();
  const firstStates = articleIds.map((id) => db.getArticleById(id).translationStatus);
  await articleWorker.triggerCodexArticleTranslationWorker();
  const secondStates = articleIds.map((id) => db.getArticleById(id).translationStatus);
  outputs.push({ case: 'article-quota-marks-items-failed', firstTrigger: firstStates, secondTrigger: secondStates });
  assert.deepEqual(firstStates, ['failed', 'pending']);
  assert.deepEqual(secondStates, ['failed', 'failed']);
} finally {
  db.closeDatabase();
}
console.log(JSON.stringify({ isolatedDirectory: work, outputs }, null, 2));
