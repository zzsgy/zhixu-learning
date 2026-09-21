import { renderStorageBrowserOverview, renderStorageDashboard } from "./storage-dashboard.js";

/**
 * 挂载“本地数据”页的备份、文件维护和浏览器配对操作。
 *
 * 导入任务仍由主应用管理，通过 loadImportJobs 回调加入同一次页面刷新，避免
 * 存储控制器知道文档、文章或视频任务的内部状态。
 */
export function mountStorageCenter({
  document,
  request,
  notify = () => {},
  formatDate,
  loadImportJobs = async () => {},
}) {
  const elements = {
    backupButton: document.querySelector("#backup-button"),
    fullBackupButton: document.querySelector("#full-backup-button"),
    backupStatus: document.querySelector("#storage-backup-status"),
    fullBackupStatus: document.querySelector("#storage-full-backup-status"),
    cleanupRetry: document.querySelector("#storage-cleanup-retry"),
    browserPairingButton: document.querySelector("#browser-pairing-button"),
    browserPairingCode: document.querySelector("#browser-pairing-code"),
    browserClientList: document.querySelector("#browser-client-list"),
    refreshButton: document.querySelector("#refresh-import-jobs"),
  };

  const createTextElement = (tagName, className, textContent) => {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = textContent;
    return element;
  };

  const loadStatus = async () => {
    const results = await Promise.allSettled([
      request("/api/storage"),
      request("/api/storage/cleanup"),
    ]);
    renderStorageDashboard(
      results[0].status === "fulfilled" ? results[0].value.storage : null,
      results[1].status === "fulfilled" ? results[1].value : null,
      document,
      results.flatMap((result, index) => result.status === "rejected"
        ? [`${index ? "文件维护" : "存储备份"}状态读取失败：${result.reason.message}`]
        : []),
    );
  };

  const renderBrowserClients = (clients) => {
    renderStorageBrowserOverview(clients, document);
    elements.browserClientList.replaceChildren();
    if (clients.length === 0) {
      elements.browserClientList.append(
        createTextElement("small", "browser-client-empty", "尚未配对浏览器扩展。"),
      );
      return;
    }
    for (const client of clients) {
      const item = document.createElement("div");
      item.className = `browser-client-item ${client.active ? "is-active" : "is-revoked"}`;
      const label = document.createElement("div");
      label.append(
        createTextElement("strong", "", client.name),
        createTextElement(
          "small",
          "",
          client.active
            ? client.lastUsedAt ? `最近使用：${formatDate(client.lastUsedAt)}` : "已配对，尚未使用"
            : "权限已撤销",
        ),
      );
      item.append(label);
      if (client.active) {
        const revokeButton = createTextElement("button", "text-button", "撤销");
        revokeButton.type = "button";
        revokeButton.addEventListener("click", async () => {
          revokeButton.disabled = true;
          try {
            await request(`/api/browser/clients/${encodeURIComponent(client.id)}`, {
              method: "DELETE",
            });
            await loadBrowserClients();
            notify("已撤销这个浏览器扩展的权限。");
          } catch (error) {
            notify(error.message);
          } finally {
            revokeButton.disabled = false;
          }
        });
        item.append(revokeButton);
      }
      elements.browserClientList.append(item);
    }
  };

  const loadBrowserClients = async () => {
    const payload = await request("/api/browser/clients");
    renderBrowserClients(payload.clients || []);
  };

  const generateBrowserPairingCode = async () => {
    elements.browserPairingButton.disabled = true;
    try {
      const payload = await request("/api/browser/pairing/start", { method: "POST" });
      elements.browserPairingCode.querySelector("strong").textContent = payload.code;
      elements.browserPairingCode.hidden = false;
      notify("配对码已生成，请在十分钟内输入浏览器扩展。");
    } catch (error) {
      notify(error.message);
    } finally {
      elements.browserPairingButton.disabled = false;
    }
  };

  const load = async () => {
    await Promise.all([loadBrowserClients(), loadImportJobs(), loadStatus()]);
  };

  const createDatabaseBackup = async () => {
    elements.backupButton.disabled = true;
    elements.fullBackupButton.disabled = true;
    elements.backupButton.textContent = "正在创建快照…";
    elements.backupStatus.textContent = "正在保存并校验数据库快照…";
    try {
      const payload = await request("/api/backups", { method: "POST" });
      notify(`${payload.message} ${payload.backupName}`);
    } catch (error) {
      notify(error.message);
    } finally {
      elements.backupButton.disabled = false;
      elements.fullBackupButton.disabled = false;
      elements.backupButton.textContent = "创建数据库快照";
      await loadStatus().catch((error) => notify(error.message));
    }
  };

  const retryCleanup = async () => {
    elements.cleanupRetry.disabled = true;
    try {
      const result = await request("/api/storage/cleanup/retry", { method: "POST" });
      notify(result.pendingFileCount
        ? `仍有 ${result.pendingFileCount} 个文件待清理，请解除占用后重试。`
        : "文件清理已完成。");
    } catch (error) {
      notify(error.message);
    } finally {
      await loadStatus().catch((error) => notify(error.message));
    }
  };

  const createFullBackup = async () => {
    elements.fullBackupButton.disabled = true;
    elements.backupButton.disabled = true;
    elements.fullBackupButton.textContent = "正在备份并校验…";
    elements.fullBackupStatus.textContent = "正在复制资料并校验完整备份…";
    try {
      const payload = await request("/api/backups/full", { method: "POST" });
      notify(payload.message);
    } catch (error) {
      notify(error.message);
    } finally {
      elements.fullBackupButton.disabled = false;
      elements.backupButton.disabled = false;
      elements.fullBackupButton.textContent = "创建完整备份并校验";
      await loadStatus().catch((error) => {
        elements.fullBackupStatus.textContent = error.message;
      });
    }
  };

  elements.backupButton.addEventListener("click", () => void createDatabaseBackup());
  elements.cleanupRetry.addEventListener("click", () => void retryCleanup());
  elements.fullBackupButton.addEventListener("click", () => void createFullBackup());
  elements.browserPairingButton.addEventListener("click", () => void generateBrowserPairingCode());
  elements.refreshButton.addEventListener("click", () => {
    void load().catch((error) => notify(error.message));
  });

  return {
    createDatabaseBackup,
    createFullBackup,
    generateBrowserPairingCode,
    load,
    loadBrowserClients,
    loadStatus,
    retryCleanup,
  };
}
