/** 将当前工作区源码（含未提交的新功能）冻结为带哈希清单的本地归档，不提交或推送 Git。 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import JSZip from "jszip";

const { values } = parseArgs({ options: { output: { type: "string" } } });
if (!values.output || !path.isAbsolute(values.output)) throw new Error("--output 必须为本地绝对目录。");
const project = path.resolve(import.meta.dirname, "..");
const output = path.resolve(values.output);
const packageInfo = JSON.parse(fs.readFileSync(path.join(project, "package.json"), "utf8"));
const name = `zhixu-source-${packageInfo.version}`;
for (const suffix of [".zip", ".manifest.json"]) {
  if (fs.existsSync(path.join(output, name + suffix))) throw new Error("版本归档已存在，拒绝覆盖。");
}
const git = args => execFileSync("git", args, { cwd: project, windowsHide: true, encoding: "utf8" });
const sourceFiles = [...new Set(git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]).split("\0").filter(Boolean))].sort();
const manifest = { version: packageInfo.version, createdAt: new Date().toISOString(),
  gitHead: git(["rev-parse", "HEAD"]).trim(), includesUncommittedChanges: Boolean(git(["status", "--porcelain"]).trim()),
  node: process.version, files: [] };
const zip = new JSZip();
for (const relative of sourceFiles) {
  if (/(^|\/)(?:data|work|output|release|node_modules|\.test-data|\.git)(\/|$)/i.test(relative)
    || /(^|\/)(?:auth\.json|rclone\.conf|\.env(?!\.example$)[^/]*)$/i.test(relative)
    || /\.(?:db|db-wal|db-shm|sqlite|key|pfx|p12)$/i.test(relative)) {
    throw new Error(`源码清单包含不允许归档的文件：${relative}`);
  }
  const file = path.resolve(project, relative);
  const canonical = fs.realpathSync(file);
  const canonicalRelative = path.relative(fs.realpathSync(project), canonical);
  if (path.isAbsolute(canonicalRelative) || canonicalRelative.startsWith("..") || fs.lstatSync(file).isSymbolicLink()) {
    throw new Error(`源码路径越界或符号链接：${relative}`);
  }
  const bytes = fs.readFileSync(file);
  if (/\.(?:mjs|js|json|md|ps1|bat|txt|example)$/i.test(relative)
    && /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{30,}\b|\bghp_[A-Za-z0-9]{30,}\b)/.test(bytes.toString("utf8"))) {
    throw new Error(`疑似秘密信息，归档已停止：${relative}`);
  }
  manifest.files.push({ path: relative, sizeBytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") });
  zip.file(relative, bytes);
}
const manifestText = JSON.stringify(manifest, null, 2);
zip.file("VERSION-MANIFEST.json", manifestText);
const archive = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
fs.mkdirSync(output, { recursive: true });
const archivePath = path.join(output, `${name}.zip`);
fs.writeFileSync(archivePath, archive, { flag: "wx" });
fs.writeFileSync(path.join(output, `${name}.manifest.json`), manifestText, { flag: "wx" });
console.log(JSON.stringify({ archive: archivePath, version: packageInfo.version, files: manifest.files.length,
  sizeBytes: archive.length, sha256: crypto.createHash("sha256").update(archive).digest("hex"), gitHead: manifest.gitHead }));
