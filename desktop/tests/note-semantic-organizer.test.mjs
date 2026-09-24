import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { organizeNotesWithCodex } from "../lib/note-semantic-organizer.mjs";

function createRunner(response, capture = {}) {
  return async (invocation) => {
    Object.assign(capture, invocation);
    const outputIndex = invocation.argumentsList.indexOf("--output-last-message");
    fs.writeFileSync(invocation.argumentsList[outputIndex + 1], JSON.stringify(response), "utf8");
    return { exitCode: 0, stdout: "", stderr: "" };
  };
}

test("Codex 智能归档使用只读临时会话且只发送笔记标题和正文", async () => {
  const invocation = {};
  const results = await organizeNotesWithCodex({
    model: "test-model",
    folders: [{ id: "folder-1", name: "AI工程" }],
    notes: [{
      targetType: "standalone",
      targetId: "note-1",
      title: "RAG评估想法",
      noteText: "需要同时观察召回率和回答正确率。",
      currentFolderName: "",
      sourceFullText: "这段来源资料全文绝不能发送",
    }],
    runner: createRunner({
      notes: [{
        noteIndex: 0,
        folderName: "AI工程",
        tags: ["RAG", "评估", "RAG"],
        summary: "记录RAG召回率与回答正确率的联合评估思路。",
      }],
    }, invocation),
  });
  assert.deepEqual(invocation.argumentsList.slice(0, 7), [
    "exec", "--ephemeral", "--ignore-user-config", "--ignore-rules",
    "--skip-git-repo-check", "--sandbox", "read-only",
  ]);
  assert.ok(invocation.argumentsList.includes("--output-schema"));
  assert.ok(invocation.argumentsList.includes("--output-last-message"));
  assert.deepEqual(invocation.argumentsList.slice(-3), ["--model", "test-model", "-"]);
  assert.match(invocation.stdinText, /RAG评估想法/);
  assert.match(invocation.stdinText, /召回率和回答正确率/);
  assert.doesNotMatch(invocation.stdinText, /来源资料全文绝不能发送/);
  assert.doesNotMatch(invocation.stdinText, /note-1/);
  assert.deepEqual(results[0], {
    targetType: "standalone",
    targetId: "note-1",
    folderName: "AI工程",
    tags: ["RAG", "评估"],
    summary: "记录RAG召回率与回答正确率的联合评估思路。",
  });
});

test("Codex 智能归档不允许覆盖人工文件夹且拒绝缺失或不完整结果", async () => {
  const base = {
    folders: [{ name: "个人项目" }],
    notes: [{
      targetType: "standalone",
      targetId: "note-2",
      title: "部署清单",
      noteText: "检查备份和回滚。",
      currentFolderName: "个人项目",
    }],
  };
  const preserved = await organizeNotesWithCodex({
    ...base,
    runner: createRunner({ notes: [{
      noteIndex: 0,
      folderName: "错误目录",
      tags: ["部署", "备份"],
      summary: "记录部署前的备份与回滚检查。",
    }] }),
  });
  assert.equal(preserved[0].folderName, "个人项目");

  await assert.rejects(() => organizeNotesWithCodex({
    ...base,
    runner: createRunner({ notes: [] }),
  }), /遗漏/);
  await assert.rejects(() => organizeNotesWithCodex({
    ...base,
    runner: createRunner({ notes: [{
      noteIndex: 0,
      folderName: "个人项目",
      tags: ["部署"],
      summary: "记录部署检查。",
    }] }),
  }), /结果不完整/);
});

test("Codex 智能归档不会把长错误日志或提示词整段返回页面", async () => {
  const privateText = "不应出现在错误信息里的笔记正文";
  await assert.rejects(
    () => organizeNotesWithCodex({
      notes: [{ targetType: "standalone", targetId: "note-3", title: "私密笔记", noteText: privateText }],
      runner: async () => ({ exitCode: 1, stdout: "", stderr: `${privateText.repeat(50)}\n末尾错误` }),
    }),
    (error) => {
      assert.match(error.message, /Codex 智能归档失败/);
      assert.ok(error.message.length < 700);
      assert.match(error.message, /末尾错误/);
      assert.doesNotMatch(error.message, new RegExp(privateText));
      return true;
    },
  );
});
