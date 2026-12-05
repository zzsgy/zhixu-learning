import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const production = 'C:/Users/1、、、/Documents/Codex/2026-07-23/new-chat/web/desktop';
const staged = path.join(import.meta.dirname, 'desktop');
const manifestPath = path.join(import.meta.dirname, 'source-manifest.json');
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const mode = process.argv[2] || 'check';
if (mode === 'init') {
  if (fs.existsSync(manifestPath)) throw new Error('Source baseline already exists.');
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: production, encoding: 'utf8' }).split('\0').filter(Boolean);
  const hashes = Object.fromEntries(files.map(file => [file, hash(path.join(production, file))]));
  fs.writeFileSync(manifestPath, JSON.stringify({ production, createdAt: new Date().toISOString(), hashes }, null, 2));
  console.log(JSON.stringify({ initialized: files.length }));
} else {
  const baseline = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (path.resolve(baseline.production) !== path.resolve(production)) throw new Error('Unexpected destination.');
  const files = new Set(Object.keys(baseline.hashes));
  for (const directory of ['lib', 'public', 'tests', 'scripts']) {
    function visit(relative) {
      for (const entry of fs.readdirSync(path.join(staged, relative), { withFileTypes: true })) {
        if (entry.isSymbolicLink()) continue;
        const item = path.join(relative, entry.name).replaceAll('\\', '/');
        if (entry.isDirectory()) visit(item);
        else if (entry.isFile()) files.add(item);
      }
    }
    visit(directory);
  }
  for (const name of ['REPAIR_STATUS.md']) if (fs.existsSync(path.join(staged, name))) files.add(name);
  const changes = [];
  for (const file of files) {
    if (file.includes('..') || path.isAbsolute(file)) throw new Error('Unsafe relative path.');
    const input = path.join(staged, file), output = path.join(production, file);
    if (!fs.existsSync(input)) throw new Error(`Staged file absent; deletion requires separate review: ${file}`);
    const inputHash = hash(input);
    const existingHash = fs.existsSync(output) ? hash(output) : null;
    if (inputHash === existingHash) continue;
    // git archive uses LF; the Windows checkout may use CRLF. Do not deploy
    // untouched text files merely to rewrite their line endings.
    if (existingHash && !fs.readFileSync(input).includes(0) && !fs.readFileSync(output).includes(0)
      && fs.readFileSync(input, 'utf8').replaceAll('\r\n', '\n') === fs.readFileSync(output, 'utf8').replaceAll('\r\n', '\n')) continue;
    if (existingHash !== (baseline.hashes[file] ?? null)) throw new Error(`Concurrent source change: ${file}`);
    changes.push({ file, sha256: inputHash });
  }
  console.log(JSON.stringify({ mode, changes }, null, 2));
  if (mode === 'deploy') {
    // All destinations were validated before any file is copied. The immutable
    // source-baseline.zip retains the original source for recovery.
    for (const { file, sha256 } of changes) {
      const output = path.join(production, file);
      fs.mkdirSync(path.dirname(output), { recursive: true });
      const temporary = `${output}.zhixu-update-${crypto.randomUUID()}`;
      fs.copyFileSync(path.join(staged, file), temporary);
      if (hash(temporary) !== sha256) throw new Error(`Copy verification failed: ${file}`);
      fs.renameSync(temporary, output);
      baseline.hashes[file] = sha256;
    }
    fs.writeFileSync(manifestPath, JSON.stringify(baseline, null, 2));
    console.log(JSON.stringify({ deployed: changes.length }));
  } else if (mode !== 'check') throw new Error('Use init, check or deploy.');
}
