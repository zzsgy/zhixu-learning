import assert from "node:assert/strict";
import test from "node:test";
import { createReadingSaveQueue } from "../public/reading-save-queue.js";

test("同一页面串行写入使用已确认版本，不串到新打开的资料", async () => {
  const calls = [];
  const workspace = { targetType: "article", targetId: "old-document", state: { updatedAt: "v1" } };
  const other = { targetType: "article", targetId: "new-document", state: { updatedAt: null } };
  const save = createReadingSaveQueue({ request: async (_url, options) => {
    const payload = JSON.parse(options.body); calls.push(payload);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { state: { updatedAt: payload.expectedUpdatedAt === "v1" ? "v2" : "v3" } };
  } });
  assert.deepEqual(await Promise.all([save(workspace, { progressPercent: 20 }), save(workspace, { noteText: "draft" }), save(other, { progressPercent: 30 })]), [true, true, true]);
  const own = calls.filter((value) => value.targetId === "old-document");
  assert.deepEqual(own.map((value) => value.expectedUpdatedAt), ["v1", "v2"]);
  assert.equal(calls.find((value) => value.targetId === "new-document").expectedUpdatedAt, null);
});

test("旧页面发生冲突后停止排队进度与正文写入，不自动重取令牌覆盖", async () => {
  const workspace = { targetType: "article", targetId: "article-1", state: { updatedAt: "old" } };
  let calls = 0, errors = 0;
  const save = createReadingSaveQueue({ request: async () => { calls++; throw Object.assign(new Error("conflict"), { status: 409 }); },
    onError: () => { errors++; } });
  assert.deepEqual(await Promise.all([save(workspace, { progressPercent: 10 }), save(workspace, { noteText: "draft" })]), [false, false]);
  assert.equal(calls, 1); assert.equal(errors, 1); assert.equal(workspace.state.updatedAt, "old");
  assert.equal(workspace.saveConflict, true);
});

test("临时断网不误标已保存，保留版本供用户重试", async () => {
  const workspace = { targetType: "paper", targetId: "paper-1", state: { updatedAt: "old" } };
  let online = false, confirmed = 0;
  const save = createReadingSaveQueue({ request: async () => {
    if (!online) throw new Error("offline");
    return { state: { updatedAt: "new" } };
  }, onSaved: () => { confirmed++; } });
  assert.equal(await save(workspace, { noteText: "draft" }), false);
  assert.equal(confirmed, 0); assert.equal(workspace.state.updatedAt, "old");
  online = true;
  assert.equal(await save(workspace, { noteText: "draft" }), true); assert.equal(confirmed, 1);
});
