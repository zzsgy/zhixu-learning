/** 已有 updated_at 作为不透明版本令牌；写入时间单调增加，不需要迁移正式库。 */
export function nextEditTimestamp(previous, candidate = new Date().toISOString()) {
  const previousTime = Date.parse(previous || "");
  const nextTime = Date.parse(candidate);
  return new Date(Number.isFinite(previousTime) ? Math.max(nextTime, previousTime + 1) : nextTime).toISOString();
}

export function assertEditVersion(changes, current, required = false) {
  const supplied = Object.hasOwn(changes, "expectedUpdatedAt");
  if (!supplied && !required) return;
  const status = supplied ? 409 : 428;
  if (!supplied || changes.expectedUpdatedAt !== (current?.updatedAt ?? null)) {
    throw Object.assign(new Error(supplied
      ? "另一端已修改这条记录，未覆盖服务器内容。请先保留当前草稿，再重新打开最新内容。"
      : "此客户端缺少编辑版本信息，请刷新页面后重试。"), {
      status, code: supplied ? "EDIT_CONFLICT" : "EDIT_VERSION_REQUIRED", current,
    });
  }
}
