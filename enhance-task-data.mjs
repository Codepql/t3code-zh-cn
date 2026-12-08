// Subscribe through T3 Code's existing authenticated, read-only renderer atoms.
export function createTaskBoard(loadClient, projectRows) {
  const connections = new Map();
  let clientPromise;
  const streams = { scheduled: 'scheduledTasksLive', workflows: 'workflowsLive' };

  function disconnect(record) {
    record.active = false;
    clearTimeout(record.timeout);
    for (const unsubscribe of record.cleanup) unsubscribe();
  }
  function setEnvironments(environments) {
    const desired = new Set(environments.map(entry => entry.id));
    for (const [id, record] of connections) {
      if (!desired.has(id)) { disconnect(record); connections.delete(id); }
    }
    for (const environment of environments) {
      const existing = connections.get(environment.id);
      if (existing) { existing.label = environment.label; continue; }
      const record = { label: environment.label, active: true, cleanup: [], scheduled: { state: 'loading' }, workflows: { state: 'loading' } };
      record.timeout = setTimeout(() => {
        for (const key of Object.keys(streams)) if (record[key].state === 'loading') record[key] = { state: 'unavailable' };
      }, 8000);
      connections.set(environment.id, record);
      clientPromise ??= Promise.resolve().then(loadClient);
      clientPromise.then(({ registry, queries }) => {
        if (!record.active) return;
        for (const [key, method] of Object.entries(streams)) {
          try {
            const query = queries[method]({ environmentId: environment.id, input: {} });
            const unsubscribe = registry.subscribe(query, result => {
              if (!record.active) return;
              const rows = projectRows(key, result);
              if (rows.state !== 'loading' || record[key].state === 'loading') record[key] = rows;
            }, { immediate: true });
            if (typeof unsubscribe === 'function') record.cleanup.push(unsubscribe);
          } catch { record[key] = { state: 'unavailable' }; }
        }
      }).catch(() => {
        if (record.active) record.scheduled = record.workflows = { state: 'unavailable' };
      });
    }
    return [...connections].map(([id, record]) => ({ id, label: record.label, scheduled: record.scheduled, workflows: record.workflows }));
  }
  return { setEnvironments, dispose() { setEnvironments([]); } };
}

export function readTaskRows(kind, result) {
  if (result?._tag === 'Failure') return { state: 'unavailable' };
  if (result?._tag !== 'Success') return { state: 'loading' };
  const source = kind === 'scheduled' ? result.value?.tasks : result.value?.runs;
  if (!Array.isArray(source)) return { state: 'unavailable' };
  const text = value => typeof value === 'string' && value.trim() ? value : null;
  const time = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
  const rows = [];
  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const id = text(kind === 'scheduled' ? item.id : item.runId);
    if (!id) continue;
    if (kind === 'scheduled') {
      const status = item.blockedByPolicy ? 'blocked' : item.enabled === false ? 'disabled' : item.lastRunStatus === 'running' ? 'running' : 'enabled';
      rows.push({ id, title: text(item.title), status, next: time(item.nextRunAt), last: time(item.lastRunAt), lastStatus: text(item.lastRunStatus) });
    } else {
      rows.push({ id, title: text(item.title) ?? text(item.workflow), status: text(item.status), last: time(item.updatedAt ?? item.startedAt) });
    }
  }
  if (kind === 'workflows') rows.sort((a, b) => Number(!['running','waiting','paused'].includes(a.status)) -
    Number(!['running','waiting','paused'].includes(b.status)) || (b.last ?? '').localeCompare(a.last ?? ''));
  else rows.sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') ||
    (a.next === null) - (b.next === null) || (a.next && b.next ? Date.parse(a.next) - Date.parse(b.next) : 0));
  return { state: 'ready', rows: rows.slice(0, 12), total: rows.length };
}
