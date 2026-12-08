// T3 Code 0.1.14's main sidebar consumes a live thread list before applying
// project filters or collapsing groups. Read that committed list only.
export function readAgentActivity(sidebar) {
  if (!sidebar) return null;
  const marker = Object.keys(sidebar).find(key => key.startsWith('__reactFiber$'));
  let fiber = marker && sidebar[marker];
  let root = fiber;
  while (root?.return) root = root.return;
  if (root?.stateNode?.current && root.stateNode.current !== root) fiber = fiber.alternate;
  const validThread = entry => typeof entry?.id === 'string' && typeof entry.environmentId === 'string' &&
    typeof entry.hasPendingApprovals === 'boolean' && typeof entry.hasPendingUserInput === 'boolean' &&
    Object.hasOwn(entry, 'archivedAt') && Object.hasOwn(entry, 'runtime') && Object.hasOwn(entry, 'latestRun');
  for (; fiber; fiber = fiber.return) {
    const caches = fiber.updateQueue?.memoCache?.data;
    if (!Array.isArray(caches)) continue;
    const sidebarCache = caches.find(cache => Array.isArray(cache) && cache.length === 308 &&
      Array.isArray(cache[28]) && Array.isArray(cache[29]) && cache[29].every(validThread));
    if (!sidebarCache) continue;
    const metadata = caches.find(cache => Array.isArray(cache) && cache.length === 35 &&
      cache[24] instanceof Map && cache[25] instanceof Map && cache[26] instanceof Map);
    return summarize(sidebarCache[29], metadata);
  }
  return null;

  function summarize(threads, metadata) {
    const active = new Set(['preparing', 'starting', 'connecting', 'running']);
    const counts = { approval: 0, input: 0, active: 0, queued: 0 };
    const rows = [];
    const seen = new Set();
    for (const thread of threads) {
      if (thread.archivedAt !== null || !thread.id || !thread.environmentId) continue;
      const runtime = thread.runtime?.status, latest = thread.latestRun?.status;
      let status;
      if (thread.hasPendingApprovals || thread.pendingSubagentRequest === 'approval') status = 'approval';
      else if (thread.hasPendingUserInput || thread.pendingSubagentRequest === 'user_input') status = 'input';
      else if (runtime === 'queued' || (latest === 'queued' && (!runtime || runtime === 'idle'))) status = 'queued';
      else if (thread.remoteWorking || active.has(runtime) || (!runtime && active.has(latest))) status = 'active';
      else continue;
      const key = JSON.stringify([thread.environmentId, thread.id]);
      if (seen.has(key)) continue;
      seen.add(key);
      counts[status]++;
      const projectKey = thread.environmentId + ':' + thread.projectId;
      const project = metadata?.[26].get(projectKey) ?? metadata?.[25].get(projectKey)?.title;
      const environment = metadata?.[24].get(thread.environmentId);
      rows.push({
        id: thread.id,
        environmentId: thread.environmentId,
        title: typeof thread.title === 'string' && thread.title ? thread.title : '未命名会话',
        project: typeof project === 'string' && project ? project : '未分组',
        environment: typeof environment === 'string' && environment ? environment : '环境 ' + thread.environmentId,
        status,
      });
    }
    const priority = ['approval', 'input', 'active', 'queued'];
    rows.sort((a, b) => a.environment.localeCompare(b.environment) || a.project.localeCompare(b.project) ||
      priority.indexOf(a.status) - priority.indexOf(b.status));
    const environments = metadata?.[24] instanceof Map ? [...metadata[24]]
      .filter(([id, label]) => typeof id === 'string' && id && typeof label === 'string')
      .map(([id, label]) => ({ id, label })) : [];
    return { counts, rows, environments };
  }
}
