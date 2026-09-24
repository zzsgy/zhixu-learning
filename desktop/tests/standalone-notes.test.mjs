import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("三种独立笔记与伴读笔记统一搜索、整理且类型筛选稳定", async () => {
  const project = path.resolve(import.meta.dirname, "..");
  const testRoot = path.join(project, ".test-data");
  fs.mkdirSync(testRoot, { recursive: true });
  const dataDirectory = fs.mkdtempSync(path.join(testRoot, "standalone-notes-"));
  process.env.ZHIXU_DATA_DIR = dataDirectory;
  process.env.ZHIXU_ENV_FILE = path.join(dataDirectory, "absent.env");
  const db = await import("../lib/database.mjs");
  try {
    const notes = ["markdown", "text", "word"].map((type) => db.createStandaloneNote(type));
    assert.deepEqual(notes.map((note) => note.noteType), ["markdown", "text", "word"]);
    assert.throws(() => db.createStandaloneNote("mindmap"), /不支持这种笔记类型/);
    db.updateStandaloneNote(notes[0].id, { title: "RAG 设计", contentText: "# 检索\n验证召回率。" });
    db.updateStandaloneNote(notes[1].id, { title: "快速记录", contentText: "待办：复现索引。" });
    db.updateStandaloneNote(notes[2].id, { title: "周报", contentText: "本周完成 Word 导出。", contentData: { html: "<h2>本周</h2><p>完成导出</p>" } });

    const learning = db.createNoteFolder("学习");
    const work = db.createNoteFolder("工作");
    assert.deepEqual(new Set(db.listNoteFolders().map((folder) => folder.name)), new Set(["学习", "工作"]));
    assert.throws(() => db.createNoteFolder("学习"), /同名/);
    assert.throws(() => db.createNoteFolder("未归档"), /保留/);
    db.assignNoteToFolder("standalone", notes[0].id, learning.id);
    db.assignNoteToFolder("standalone", notes[2].id, work.id);
    assert.equal(db.getStandaloneNote(notes[0].id).folderId, learning.id);
    assert.equal(db.listAllNotes({ folderId: learning.id }).total, 1);
    assert.equal(db.listAllNotes({ folderId: "unfiled" }).total, 1);
    assert.equal(db.renameNoteFolder(learning.id, "课程").name, "课程");

    assert.equal(db.listAllNotes().total, 3);
    assert.equal(db.listAllNotes({ query: "召回率" }).items[0].noteType, "markdown");
    assert.equal(db.getNoteLibrarySummary().noteCount, 3);
    assert.equal(db.listAllNotes({ updatedAfter: "2000-01-01T00:00:00.000Z" }).total, 3);
    assert.equal(db.deleteNoteFolder(work.id), true);
    assert.equal(db.getStandaloneNote(notes[2].id).folderId, null);
    assert.equal(db.getNoteLibrarySummary().unfiledCount, 2);
    assert.equal(db.deleteStandaloneNote(notes[1].id), true);
    assert.equal(db.getStandaloneNote(notes[1].id), null);

    const pending = db.listPendingNoteOrganizations();
    assert.equal(pending.length, 2);
    const byId = new Map(pending.map((note) => [note.targetId, note]));
    db.saveNoteOrganizations([
      {
        targetType: "standalone", targetId: notes[0].id, folderName: "模型建议但不覆盖",
        tags: ["RAG", "召回率"], summary: "记录RAG检索设计与召回率验证。",
        contentHash: db.createNoteOrganizationHash(byId.get(notes[0].id)),
      },
      {
        targetType: "standalone", targetId: notes[2].id, folderName: "项目管理",
        tags: ["周报", "Word导出"], summary: "记录本周Word导出的完成情况。",
        contentHash: db.createNoteOrganizationHash(byId.get(notes[2].id)),
      },
    ]);
    assert.equal(db.getStandaloneNote(notes[0].id).folderId, learning.id);
    assert.equal(db.getStandaloneNote(notes[2].id).organizationSummary, "记录本周Word导出的完成情况。");
    assert.deepEqual(db.getStandaloneNote(notes[2].id).tags, ["周报", "Word导出"]);
    assert.equal(db.listAllNotes({ query: "Word导出" }).total, 1);
    assert.equal(db.listPendingNoteOrganizations().length, 0);
    assert.deepEqual(new Set(db.listRecentNoteOrganizations().map((note) => note.targetId)), new Set([notes[0].id, notes[2].id]));
    db.updateStandaloneNote(notes[2].id, { contentText: "本周完成 Word 导出，并补充发布检查。" });
    assert.equal(db.listPendingNoteOrganizations().length, 1);
  } finally {
    db.closeDatabase();
    fs.rmSync(dataDirectory, { recursive: true, force: true });
  }
});
