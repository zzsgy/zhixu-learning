/** 每个阅读上下文串行保存；遇到其他端的版本冲突后，不重新取版本强行覆盖。 */
export function createReadingSaveQueue({ request, onSaved = () => {}, onError = () => {} }) {
  const queues = new WeakMap();
  return function save(workspace, changes) {
    const previous = queues.get(workspace) || Promise.resolve();
    const pending = previous.catch(() => {}).then(async () => {
      if (workspace.saveConflict) return false;
      try {
        const result = await request("/api/reading-workspace", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...changes, targetType: workspace.targetType, targetId: workspace.targetId,
            expectedUpdatedAt: workspace.state.updatedAt ?? null }),
        });
        workspace.state = result.state;
        onSaved(workspace, changes);
        return true;
      } catch (error) {
        if ([409, 428].includes(error.status)) workspace.saveConflict = true;
        onError(workspace, changes, error);
        return false;
      }
    });
    queues.set(workspace, pending);
    return pending;
  };
}
