import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseHTML } from "linkedom";
import { mountStorageCenter } from "../public/storage-center.js";

const html = fs.readFileSync(new URL("../public/index.html", import.meta.url), "utf8");

function createHarness(overrides = {}) {
  const document = parseHTML(html).document;
  const calls = [];
  const notices = [];
  let importLoads = 0;
  const request = async (path, options = {}) => {
    calls.push({ path, method: options.method || "GET" });
    if (overrides[path]) return overrides[path](options);
    if (path === "/api/storage") {
      return {
        storage: {
          dataDirectory: "D:\\ZhixuData\\data",
          databasePath: "D:\\ZhixuData\\data\\zhixu.db",
          attachmentDirectory: "D:\\ZhixuData\\data\\attachments",
          backupDirectory: "D:\\ZhixuData\\data\\backups",
          latestDatabaseBackup: {
            path: "D:\\ZhixuData\\data\\backups\\latest.db",
            createdAt: "2026-09-21T02:00:00Z",
            sizeBytes: 1024,
          },
        },
      };
    }
    if (path === "/api/storage/cleanup") return { pendingFileCount: 0, pending: [] };
    if (path === "/api/browser/clients") {
      return { clients: [{ id: "client-1", name: "Chrome", active: true, lastUsedAt: null }] };
    }
    if (path === "/api/browser/pairing/start") return { code: "123456" };
    if (path === "/api/backups") return { message: "备份完成", backupName: "latest.db" };
    if (path === "/api/backups/full") return { message: "完整备份完成" };
    if (path === "/api/storage/cleanup/retry") return { pendingFileCount: 0 };
    if (path === "/api/browser/clients/client-1") return {};
    throw new Error(`unexpected request: ${path}`);
  };
  const center = mountStorageCenter({
    document,
    request,
    notify: (message) => notices.push(message),
    formatDate: (value) => value,
    loadImportJobs: async () => { importLoads += 1; },
  });
  return { calls, center, document, getImportLoads: () => importLoads, notices };
}

test("本地数据控制器统一刷新存储、浏览器客户端和导入任务", async () => {
  const harness = createHarness();
  await harness.center.load();
  assert.equal(harness.getImportLoads(), 1);
  assert.deepEqual(
    harness.calls.map(({ path }) => path).sort(),
    ["/api/browser/clients", "/api/storage", "/api/storage/cleanup"].sort(),
  );
  assert.equal(harness.document.querySelector("#storage-data-path").textContent, "D:\\ZhixuData\\data");
  assert.equal(harness.document.querySelector("#storage-backup-status").textContent, "数据库快照仅保留最新一份。");
  assert.equal(harness.document.querySelector("#storage-browser-state").textContent, "已连接 1 个");
  assert.match(harness.document.querySelector("#browser-client-list").textContent, /Chrome/);
});

test("备份、完整备份和清理操作恢复按钮并重新读取真实状态", async () => {
  const harness = createHarness();
  await harness.center.createDatabaseBackup();
  await harness.center.createFullBackup();
  await harness.center.retryCleanup();
  assert.equal(harness.document.querySelector("#backup-button").disabled, false);
  assert.equal(harness.document.querySelector("#full-backup-button").disabled, false);
  assert.equal(harness.document.querySelector("#backup-button").textContent, "创建数据库快照");
  assert.equal(harness.document.querySelector("#full-backup-button").textContent, "创建完整备份并校验");
  assert.deepEqual(
    harness.calls.filter(({ method }) => method === "POST").map(({ path }) => path),
    ["/api/backups", "/api/backups/full", "/api/storage/cleanup/retry"],
  );
  assert.deepEqual(harness.notices, ["备份完成 latest.db", "完整备份完成", "文件清理已完成。"]);
  assert.equal(harness.calls.filter(({ path }) => path === "/api/storage").length, 3);
});

test("配对、撤销和部分状态读取失败都在模块内安全处理", async () => {
  let storageReads = 0;
  const harness = createHarness({
    "/api/storage": async () => {
      storageReads += 1;
      if (storageReads === 1) throw new Error("数据库繁忙");
      return { storage: {} };
    },
  });
  await harness.center.loadStatus();
  assert.equal(harness.document.querySelector("#storage-snapshot-state").textContent, "状态未知");
  assert.match(harness.document.querySelector("#storage-last-error").textContent, /数据库繁忙/);
  await harness.center.generateBrowserPairingCode();
  assert.equal(harness.document.querySelector("#browser-pairing-code strong").textContent, "123456");
  assert.equal(harness.document.querySelector("#browser-pairing-code").hidden, false);
  await harness.center.loadBrowserClients();
  harness.document.querySelector("#browser-client-list button").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(harness.calls.some(({ path, method }) => path === "/api/browser/clients/client-1" && method === "DELETE"));
  assert.ok(harness.notices.includes("已撤销这个浏览器扩展的权限。"));
});
