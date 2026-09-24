/** 恢复演练的启动边界与只读 API 白名单；不导入数据库或私密配置。 */
import fs from "node:fs";
import path from "node:path";

export const restoreDrillMarkerName = ".zhixu-restore-drill.json";

function overlaps(first, second) {
  const inside = (child, parent) => {
    const relative = path.relative(parent, child);
    return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`));
  };
  return inside(first, second) || inside(second, first);
}

/** 必须由恢复工具生成标记；在数据库打开前拒绝生产路径、备份路径及错误端口。 */
export function readRestoreDrillMode(environment = process.env) {
  if (environment.ZHIXU_RESTORE_DRILL !== "1") return { enabled: false, runId: null };
  if (!environment.ZHIXU_DATA_DIR?.trim()) throw new Error("恢复演练必须显式指定独立数据目录。");
  const root = fs.realpathSync(path.resolve(environment.ZHIXU_DATA_DIR));
  const markerPath = path.join(root, restoreDrillMarkerName);
  if (!fs.lstatSync(markerPath).isFile() || fs.lstatSync(markerPath).isSymbolicLink()) {
    throw new Error("恢复演练标记必须是普通文件。");
  }
  const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
  if (marker.kind !== "zhixu-restore-drill" || !/^[a-f0-9-]{36}$/.test(marker.runId || "")
    || typeof marker.restoredDirectory !== "string" || typeof marker.productionDirectory !== "string"
    || typeof marker.backupDirectory !== "string") throw new Error("恢复演练标记无效。");
  if (path.relative(root, fs.realpathSync(marker.restoredDirectory)) !== ""
    || overlaps(root, fs.realpathSync(marker.productionDirectory))
    || overlaps(root, fs.realpathSync(marker.backupDirectory))) {
    throw new Error("恢复演练目录与正式数据或备份目录重叠。");
  }
  const port = Number(environment.ZHIXU_PORT);
  if (environment.ZHIXU_HOST !== "127.0.0.1" || !Number.isInteger(port)
    || port < 1024 || port > 65535 || port === 47821) {
    throw new Error("恢复演练必须使用独立端口及 127.0.0.1。");
  }
  return { enabled: true, runId: marker.runId };
}

const safeReads = new Set([
  "/api/health", "/api/storage", "/api/documents", "/api/articles", "/api/papers",
  "/api/notes", "/api/reading-workspace", "/api/activity-dashboard", "/api/search",
]);

/** 部分 GET 会联网下载或运行工具，因此不能只按 HTTP 方法放行。 */
export function isRestoreDrillRequestAllowed(method, pathname) {
  if (method !== "GET") return false;
  return safeReads.has(pathname)
    || /^\/api\/(?:articles|papers|notes)\/[^/]+$/.test(pathname)
    || /^\/api\/documents\/[^/]+\/(?:download|view)$/.test(pathname);
}
