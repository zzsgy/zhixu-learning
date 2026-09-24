/** 校验已下载备份，恢复至独立目录，启动受限实例并记录全库与 API 验收。 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { restoreFullBackup, verifyFullBackup } from "../lib/backup-service.mjs";
import { restoreDrillMarkerName } from "../lib/restore-drill-mode.mjs";

const { values } = parseArgs({ options: {
  backup: { type: "string" }, target: { type: "string" }, "production-data": { type: "string" },
  port: { type: "string", default: "47841" }, "hold-ms": { type: "string", default: "65000" },
} });
for (const key of ["backup", "target", "production-data"]) {
  if (!values[key] || !path.isAbsolute(values[key])) throw new Error(`--${key} 必须为显式绝对路径。`);
}
const backup = fs.realpathSync(values.backup);
const target = path.resolve(values.target);
const production = fs.realpathSync(values["production-data"]);
const port = Number(values.port);
const holdMs = Number(values["hold-ms"]);
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535 && port !== 47821, "必须使用独立端口");
assert.ok(Number.isInteger(holdMs) && holdMs >= 0 && holdMs <= 120000, "hold-ms 必须在 0..120000 范围");
const reportPath = `${target}.report.json`;
assert.equal(fs.existsSync(reportPath), false, "报告已存在，拒绝覆盖；请使用新的演练目标");
const report = { kind: "zhixu-restore-drill-report", startedAt: new Date().toISOString(),
  status: "running", backup, target, production, port, holdMs, checks: [] };
let child;
let exitPromise;
let serverOutput = "";
let restored = false;

function check(name, detail) {
  report.checks.push({ name, ...detail });
  console.log(JSON.stringify({ check: name, ...detail }));
}

/** 对每张用户表计算顺序无关的逻辑指纹，不在报告中输出正文、标题或凭据。 */
function fingerprintDatabase(file) {
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    assert.deepEqual(database.prepare("PRAGMA quick_check").all().map(x => x.quick_check), ["ok"]);
    assert.equal(database.prepare("PRAGMA foreign_key_check").all().length, 0);
    const result = {};
    const tables = database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    for (const { name } of tables) {
      const hashes = [];
      const statement = database.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
      statement.setReadBigInts(true);
      for (const row of statement.iterate()) hashes.push(crypto.createHash("sha256")
        .update(JSON.stringify(row, (_key, value) => typeof value === "bigint" ? value.toString() : value)).digest("hex"));
      result[name] = { count: hashes.length, sha256: crypto.createHash("sha256").update(hashes.sort().join("\n")).digest("hex") };
    }
    return result;
  } finally { database.close(); }
}

async function responseAt(route, method = "GET") {
  return fetch(`http://127.0.0.1:${port}${route}`, { method, signal: AbortSignal.timeout(20000) });
}

try {
  const probe = net.createServer();
  probe.listen(port, "127.0.0.1");
  await once(probe, "listening");
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  report.backupVerification = await verifyFullBackup(backup);
  report.baseline = fingerprintDatabase(path.join(backup, "zhixu.db"));
  report.restore = await restoreFullBackup(backup, target, { dataDirectory: production });
  restored = true;
  assert.deepEqual(fingerprintDatabase(path.join(target, "zhixu.db")), report.baseline);
  check("all-restored-tables-match-backup", { tableCount: Object.keys(report.baseline).length });
  const runId = crypto.randomUUID();
  fs.writeFileSync(path.join(target, restoreDrillMarkerName), JSON.stringify({
    kind: "zhixu-restore-drill", runId, restoredDirectory: target,
    productionDirectory: production, backupDirectory: backup,
  }, null, 2), { flag: "wx" });
  // 只保留启动 Node 所需的系统环境，不继承密钥、代理、模型配置或生产数据路径。
  const environment = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => /^(PATH|PATHEXT|SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|TEMP|TMP)$/i.test(key)));
  Object.assign(environment, { ZHIXU_RESTORE_DRILL: "1", ZHIXU_DATA_DIR: target,
    ZHIXU_HOST: "127.0.0.1", ZHIXU_PORT: String(port), ZHIXU_NO_BROWSER: "1" });
  const project = path.resolve(import.meta.dirname, "..");
  child = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "server.mjs"], {
    cwd: project, env: environment, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
  });
  exitPromise = new Promise(resolve => {
    child.once("exit", (code, signal) => resolve({ code, signal }));
    child.once("error", error => resolve({ error: error.message }));
  });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", bytes => { serverOutput = (serverOutput + bytes).slice(-16000); });
  let health;
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`演练服务启动失败：${serverOutput}`);
    try {
      const response = await responseAt("/api/health");
      if (response.ok) { health = await response.json(); break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(health, "演练服务未就绪");
  assert.equal(health.restoreDrill, true);
  assert.equal(health.restoreDrillId, runId, "不得连到其它运行中的服务");
  assert.equal(health.deepSeekConfigured, false);
  assert.equal(health.githubTokenConfigured, false);
  check("isolated-service-ready-without-production-secrets", { port });
  for (const route of ["/", "/api/documents", "/api/articles", "/api/papers", "/api/notes", "/api/activity-dashboard", "/api/search?q=AI"]) {
    const response = await responseAt(route);
    assert.equal(response.status, 200, `${route} 不可读取`);
    const body = await response.text();
    assert.ok(body.length > 0);
    check("http-read", { route, bytes: Buffer.byteLength(body) });
  }
  const storage = await (await responseAt("/api/storage")).json();
  assert.equal(path.resolve(storage.storage.dataDirectory), target);
  const noteLibrary = await (await responseAt("/api/notes")).json();
  assert.equal(noteLibrary.folders.length, report.baseline.note_folders?.count || 0);
  check("note-folders-and-organizations", { folders: noteLibrary.folders.length,
    organized: report.baseline.note_organizations?.count || 0, visibleNotes: noteLibrary.total });
  for (const [method, route] of [
    ["POST", "/api/notes/organize"], ["POST", "/api/backups/full"], ["PATCH", "/api/reading-workspace"],
    ["DELETE", "/api/notes/not-a-real-id"], ["GET", "/api/paper-reminder"], ["GET", "/api/article-images?url=https://example.com/x.png"],
  ]) {
    const response = await responseAt(route, method);
    assert.equal(response.status, 403, `演练不应放行 ${method} ${route}`);
    await response.arrayBuffer();
    check("blocked-side-effect", { method, route });
  }
  const snapshot = new DatabaseSync(path.join(backup, "zhixu.db"), { readOnly: true });
  try {
    for (const table of ["articles", "papers", "standalone_notes"]) {
      const sample = snapshot.prepare(`SELECT id FROM ${table} ORDER BY id LIMIT 1`).get();
      if (!sample) continue;
      const route = `/api/${table === "standalone_notes" ? "notes" : table}/${encodeURIComponent(sample.id)}`;
      const response = await responseAt(route);
      assert.equal(response.status, 200);
      await response.arrayBuffer();
      check("detail-read", { type: table });
    }
    for (const extension of [".pdf", ".docx", ".txt"]) {
      const sample = snapshot.prepare("SELECT id, sha256, size_bytes FROM documents WHERE extension=? ORDER BY size_bytes LIMIT 1").get(extension);
      if (!sample) continue;
      const response = await responseAt(`/api/documents/${encodeURIComponent(sample.id)}/download`);
      assert.equal(response.status, 200);
      const hash = crypto.createHash("sha256");
      let size = 0;
      for await (const chunk of response.body) { size += chunk.length; hash.update(chunk); }
      assert.equal(size, sample.size_bytes);
      assert.equal(hash.digest("hex"), sample.sha256);
      check("original-attachment-http-hash", { extension, bytes: size });
    }
    const reading = snapshot.prepare("SELECT target_type, target_id FROM reading_states ORDER BY updated_at DESC LIMIT 1").get();
    if (reading) {
      const query = new URLSearchParams({ targetType: reading.target_type, targetId: reading.target_id });
      const response = await responseAt(`/api/reading-workspace?${query}`);
      assert.equal(response.status, 200);
      await response.arrayBuffer();
      check("reading-workspace-restored", { type: reading.target_type });
    }
  } finally { snapshot.close(); }
  console.log(JSON.stringify({ waitingForBackgroundIsolationMs: holdMs }));
  await new Promise(resolve => setTimeout(resolve, holdMs));
  assert.deepEqual(fingerprintDatabase(path.join(target, "zhixu.db")), report.baseline,
    "演练读取和等待期间，数据库逻辑内容不应变化");
  check("all-tables-unchanged-after-service-and-timer-window", { holdMs });
  assert.equal(fs.readdirSync(path.join(target, "backups")).length, 0, "演练不得自动创建或清理备份");
  report.status = "passed";
} catch (error) {
  report.status = "failed";
  report.error = String(error.stack || error);
  process.exitCode = 1;
} finally {
  if (child && child.exitCode === null && !child.killed) child.kill();
  if (exitPromise) {
    let timer;
    const stopped = await Promise.race([exitPromise, new Promise(resolve => { timer = setTimeout(() => resolve(null), 10000); })]);
    clearTimeout(timer);
    report.serverStopped = Boolean(stopped);
    if (!stopped) { report.status = "failed"; report.error = "演练服务未确认停止。"; process.exitCode = 1; }
  }
  report.finishedAt = new Date().toISOString();
  // 只在安全恢复成功创建了目标后写报告；拒绝目标时不在未知位置产生文件。
  if (restored) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(JSON.stringify({ status: report.status, report: restored ? reportPath : null, error: report.error || null }));
}
