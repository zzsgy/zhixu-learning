// 本次明确授权的论文归档；before 保留操作前归属，便于核对或恢复。
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:47821';
const folders = {
  foundation: ['pf_d3e8ab13-3725-44ab-ac8b-33918252096c', '语言模型基础'],
  models: ['pf_fb9aa5d6-974e-40b2-99e9-79d172cf23c3', '大模型架构与训练'],
  rag: ['pf_9d6121a7-b27f-469e-be88-2b3a6e4745b6', '检索增强与知识库'],
  vectors: ['pf_b2158a60-bd07-4743-afcf-c6e1d2e07bb8', '向量检索与索引'],
  agents: ['pf_26038129-a97f-488e-b356-e8a3878b69e7', '智能体与工具调用'],
  biology: ['pf_65909176-231a-4476-bc83-419efbe74fc0', '生物智能与蛋白质'],
};
const plan = [
  ['paper_ebf407a0-8ede-4e10-9df5-7cbf72e7f82e','agents','agents'],
  ['candidate_05ac370e-7cb3-4857-87a8-07bc341cf7ee','agents','agents'],
  ['paper_57ae09c3-aaea-485d-b3f4-762e6bc7a959','rag',null],
  ['paper_bb6710cb-6edb-4fd6-aef6-e21c0781309c','models','foundation'],
  ['paper_2203a5a5-4682-482b-acf9-fb4d6ddbdd9b','models','models'],
  ['paper_6da35d5c-8a45-4862-b946-59e4a26c6c64','foundation','agents'],
  ['paper_8e6b2283-6380-4c0a-ab95-661545b90786','foundation',null],
  ['paper_a88942e1-0abd-4734-ad9b-d940fd840287','foundation',null],
  ['paper_6886c56e-cd6f-40ea-a440-c50ad93f9ce1','foundation',null],
  ['candidate_01852be5-417f-4707-8af5-0741cb8071bc','rag',null],
  ['paper_e261eef3-82e3-4fab-8b57-c8f2221dd107','biology',null],
  ['paper_41a5fd37-f45e-406e-ae28-48e89111c1f9','agents',null],
  ['candidate_22b41b7a-d847-409d-be2a-544598fc63a2','models',null],
  ['paper_817b64cb-a97d-4898-87ea-25002bda09de','vectors',null],
  ['paper_79074c74-734f-4d49-abed-e34888666701','vectors',null],
  ['paper_c4bf0406-bc55-4ba7-971d-dc26169c3eae','rag',null],
  ['paper_cfe9f0bf-e5fc-4f74-9399-ce8b0cae4f86','models',null],
  ['candidate_264633bd-3354-4221-bda1-35b090bb79ab','models',null],
];
async function request(route, options) {
  const response = await fetch(base + route, options);
  const result = await response.json();
  assert(response.ok, JSON.stringify(result));
  return result;
}
const before = await request('/api/papers?page=1');
assert.equal(before.total, 18);
assert.equal(before.papers.length, 18);
const originalFolders = (await request('/api/paper-folders')).folders;
assert.equal(originalFolders.length, 6);
for (const [id, name] of Object.values(folders)) {
  const current = originalFolders.find(f => f.id === id);
  assert.equal(current?.name, name);
  assert.equal(current.parentId, null);
}
for (const [id,, prior] of plan) {
  const paper = before.papers.find(p => p.id === id);
  assert(paper, `Missing paper: ${id}`);
  assert.equal(paper.folderId || null, prior ? folders[prior][0] : null, `归属发生变化，请重新核对：${paper.title}`);
}
if (!process.argv.includes('--apply')) {
  console.log('Validated 18 papers and 6 folders; pass --apply to assign 15 papers.');
  process.exit(0);
}
for (const [key, [folderId, name]] of Object.entries(folders)) {
  const paperIds = plan.filter(([, target, prior]) => target === key && target !== prior).map(([id]) => id);
  if (!paperIds.length) continue;
  const response = await request('/api/paper-folder-items', {
    method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify({paperIds,folderId}),
  });
  assert.equal(response.movedCount, paperIds.length);
  console.log(`${name}: moved ${response.movedCount}`);
}
const after = await request('/api/papers?page=1');
assert.equal(after.total, 18);
assert.equal(after.unfiledCount, 0);
assert.deepEqual(after.papers.map(p => p.id).sort(), before.papers.map(p => p.id).sort());
for (const [id, target] of plan) assert.equal(after.papers.find(p => p.id === id).folderId, folders[target][0]);
const result = (await request('/api/paper-folders')).folders;
assert.deepEqual(result.map(f => [f.id,f.name,f.parentId]), originalFolders.map(f => [f.id,f.name,f.parentId]));
console.log(JSON.stringify({total:after.total, unfiled:after.unfiledCount, folders:result.map(f => ({name:f.name,count:f.count}))},null,2));
