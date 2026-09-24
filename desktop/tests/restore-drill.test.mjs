import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { isRestoreDrillRequestAllowed, readRestoreDrillMode, restoreDrillMarkerName } from "../lib/restore-drill-mode.mjs";

test("恢复演练默认关闭，需独立目录标记、回环地址和独立端口", t => {
  assert.deepEqual(readRestoreDrillMode({}), { enabled: false, runId: null });
  assert.throws(() => readRestoreDrillMode({ ZHIXU_RESTORE_DRILL: "1" }), /独立数据目录/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zhixu-drill-mode-"));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const name of ["production", "backup", "restored"]) fs.mkdirSync(path.join(root, name));
  const target = path.join(root, "restored");
  const marker = { kind: "zhixu-restore-drill", runId: crypto.randomUUID(), restoredDirectory: target,
    productionDirectory: path.join(root, "production"), backupDirectory: path.join(root, "backup") };
  const env = { ZHIXU_RESTORE_DRILL: "1", ZHIXU_DATA_DIR: target, ZHIXU_HOST: "127.0.0.1", ZHIXU_PORT: "47842" };
  assert.throws(() => readRestoreDrillMode(env));
  fs.writeFileSync(path.join(target, restoreDrillMarkerName), JSON.stringify(marker));
  assert.equal(readRestoreDrillMode(env).runId, marker.runId);
  assert.throws(() => readRestoreDrillMode({ ...env, ZHIXU_HOST: "0.0.0.0" }), /独立端口/);
  assert.throws(() => readRestoreDrillMode({ ...env, ZHIXU_PORT: "47821" }), /独立端口/);
  fs.writeFileSync(path.join(target, restoreDrillMarkerName), JSON.stringify({ ...marker, productionDirectory: root }));
  assert.throws(() => readRestoreDrillMode(env), /重叠/);
});

test("恢复演练只放行已审查的纯读取 API，拒绝写入和有副作用的 GET", () => {
  for (const route of ["/api/health", "/api/notes", "/api/documents/id/download", "/api/articles/id", "/api/papers/id"]) {
    assert.equal(isRestoreDrillRequestAllowed("GET", route), true);
    for (const method of ["POST", "PATCH", "DELETE"]) assert.equal(isRestoreDrillRequestAllowed(method, route), false);
  }
  for (const route of ["/api/article-images", "/api/paper-reminder", "/api/ocr/status", "/api/papers/id/pdf", "/api/notes/organize/extra"]) {
    assert.equal(isRestoreDrillRequestAllowed("GET", route), false);
  }
});

test("真实子进程可从完整备份恢复并验证，且不继承生产密钥或运行后台任务", { timeout: 90000 }, t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "zhixu-drill-e2e-"));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  const project = path.resolve(import.meta.dirname, "..");
  const production = path.join(root, "production");
  const seeded = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "--input-type=module", "-e", `
    const db = await import('./lib/database.mjs');
    db.createNoteFolder('保留文件夹');
    const note = db.createStandaloneNote('markdown');
    db.updateStandaloneNote(note.id, { title: '演练笔记', contentText: '这段正文必须保持不变' });
    db.updateNoteOrganizationSettings({ enabled: true, semanticEnabled: true, nextRunAt: '2020-01-01T00:00:00.000Z' });
    console.log(JSON.stringify(await db.createFullKnowledgeBackup()));
  `], { cwd: project, env: { ...process.env, ZHIXU_RESTORE_DRILL: "0", ZHIXU_DATA_DIR: production,
    ZHIXU_ENV_FILE: path.join(root, "no-secrets.env") }, encoding: "utf8", windowsHide: true });
  assert.equal(seeded.status, 0, seeded.stderr);
  const backup = JSON.parse(seeded.stdout.trim().split(/\r?\n/).at(-1)).path;
  const result = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/restore-drill.mjs",
    "--backup", backup, "--target", path.join(root, "restored"), "--production-data", production,
    "--port", "47842", "--hold-ms", "100"], { cwd: project, encoding: "utf8", windowsHide: true,
    timeout: 70000, env: { ...process.env, DEEPSEEK_API_KEY: "test-must-not-inherit", GITHUB_TOKEN: "test-must-not-inherit" } });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(fs.readFileSync(path.join(root, "restored.report.json"), "utf8"));
  assert.equal(report.status, "passed");
  assert.equal(report.serverStopped, true);
  assert.equal(report.baseline.standalone_notes.count, 1);
  assert.equal(report.baseline.note_folders.count, 1);
});
