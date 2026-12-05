import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createFullBackup, verifyFullBackup } from './desktop/lib/backup-service.mjs';
const dataDirectory = 'D:/ZhixuData/data';
const database = new DatabaseSync(path.join(dataDirectory, 'zhixu.db'), { readOnly: true });
try {
  const before = Object.fromEntries(['documents', 'articles', 'papers', 'folders', 'reading_annotations'].map(table => [table, database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n]));
  const backup = await createFullBackup(database, { dataDirectory, backupDirectory: path.join(dataDirectory, 'backups') });
  const verification = await verifyFullBackup(backup.path);
  const result = { before, backup, verification };
  fs.writeFileSync(path.join(import.meta.dirname, 'backup-before-deploy.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally { database.close(); }
