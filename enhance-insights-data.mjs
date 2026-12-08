// Subscribe through T3 Code's existing read-only usageSummary renderer atom.
export function createInsightsBoard(loadClient, readSummary) {
  const connections = new Map();
  let clientPromise;

  function formatDay(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  function recentWindow(days = 7, now = new Date()) {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const start = new Date(end);
    start.setDate(end.getDate() - (days - 1));
    const list = [];
    for (let i = 0; i < days; i++) {
      const cursor = new Date(start);
      cursor.setDate(start.getDate() + i);
      list.push(formatDay(cursor));
    }
    let timeZone = 'UTC';
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { /* fallback */ }
    return { sinceDay: list[0], untilDay: list[list.length - 1], days: list, timeZone, resolution: 'day' };
  }
  function disconnect(record) {
    record.active = false;
    clearTimeout(record.timeout);
    for (const unsubscribe of record.cleanup) unsubscribe();
  }
  function setEnvironments(environments, days = 7, now = new Date()) {
    const span = days === 30 ? 30 : 7;
    const window = recentWindow(span, now);
    const windowKey = window.sinceDay + ':' + window.untilDay;
    const desired = new Set(environments.map(entry => entry.id));
    for (const [id, record] of connections) {
      if (!desired.has(id) || record.windowKey !== windowKey) {
        disconnect(record);
        connections.delete(id);
      }
    }
    for (const environment of environments) {
      const existing = connections.get(environment.id);
      if (existing) { existing.label = environment.label; continue; }
      const record = { label: environment.label, windowKey, active: true, cleanup: [], summary: { state: 'loading' } };
      record.timeout = setTimeout(() => {
        if (record.summary.state === 'loading') record.summary = { state: 'unavailable' };
      }, 8000);
      connections.set(environment.id, record);
      clientPromise ??= Promise.resolve().then(loadClient);
      clientPromise.then(({ registry, queries }) => {
        if (!record.active) return;
        if (typeof queries?.usageSummary !== 'function') {
          record.summary = { state: 'unavailable' };
          return;
        }
        try {
          const input = {
            sinceDay: window.sinceDay,
            untilDay: window.untilDay,
            timeZone: window.timeZone,
            resolution: window.resolution,
          };
          const query = queries.usageSummary({ environmentId: environment.id, input });
          const unsubscribe = registry.subscribe(query, result => {
            if (!record.active) return;
            const parsed = readSummary(result, window.days);
            if (parsed.state !== 'loading' || record.summary.state === 'loading') record.summary = parsed;
          }, { immediate: true });
          if (typeof unsubscribe === 'function') record.cleanup.push(unsubscribe);
        } catch {
          record.summary = { state: 'unavailable' };
        }
      }).catch(() => {
        if (record.active) record.summary = { state: 'unavailable' };
      });
    }
    return [...connections].map(([id, record]) => ({ id, label: record.label, summary: record.summary }));
  }
  return { setEnvironments, dispose() { setEnvironments([]); } };
}

export function readUsageSummary(result, expectedDays = []) {
  if (result?._tag === 'Failure') return { state: 'unavailable' };
  if (result?._tag !== 'Success') return { state: 'loading' };
  const buckets = result.value?.buckets;
  if (!Array.isArray(buckets)) return { state: 'unavailable' };
  const num = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
  const text = v => typeof v === 'string' && v.trim() ? v.trim() : null;
  const rows = [];
  for (const bucket of buckets) {
    if (!bucket || typeof bucket !== 'object') continue;
    const totals = bucket.totals ?? {};
    const uncached = num(totals.uncachedInputTokens);
    const cached = num(totals.cachedInputTokens);
    const cacheWrite = num(totals.cacheCreationTokens);
    const output = num(totals.outputTokens);
    const reasoning = num(totals.reasoningTokens);
    const totalTokens = uncached + cached + cacheWrite + output + reasoning;
    rows.push({
      day: text(bucket.day),
      provider: text(bucket.provider) ?? 'unknown',
      model: text(bucket.model) ?? 'unknown',
      uncached,
      cached,
      cacheWrite,
      output: output + reasoning,
      totalTokens,
      costUsd: num(bucket.costUsd),
      cacheSavingsUsd: num(bucket.cacheSavingsUsd),
      records: num(bucket.records),
      sessions: num(bucket.sessions),
    });
  }
  return { state: 'ready', days: expectedDays, rows };
}

export function aggregateInsights(environments) {
  if (!Array.isArray(environments) || !environments.length) return { state: 'empty' };
  const ready = environments.filter(env => env.summary?.state === 'ready');
  if (!ready.length) {
    return { state: environments.some(env => env.summary?.state === 'loading') ? 'loading' : 'unavailable' };
  }
  const daySet = new Set();
  for (const env of ready) for (const d of env.summary.days ?? []) daySet.add(d);
  const dailyMap = new Map([...daySet].sort().map(day => [day, {
    day, uncached: 0, cached: 0, output: 0, totalTokens: 0, costUsd: 0, records: 0,
  }]));
  const modelMap = new Map();
  let totalTokens = 0, uncached = 0, cached = 0, cacheWrite = 0, output = 0;
  let costUsd = 0, cacheSavingsUsd = 0, records = 0, sessions = 0;

  for (const env of ready) {
    for (const row of env.summary.rows ?? []) {
      totalTokens += row.totalTokens;
      uncached += row.uncached;
      cached += row.cached;
      cacheWrite += row.cacheWrite;
      output += row.output;
      costUsd += row.costUsd;
      cacheSavingsUsd += row.cacheSavingsUsd;
      records += row.records;
      sessions += row.sessions;
      if (row.day) {
        if (!dailyMap.has(row.day)) {
          dailyMap.set(row.day, { day: row.day, uncached: 0, cached: 0, output: 0, totalTokens: 0, costUsd: 0, records: 0 });
        }
        const dayEntry = dailyMap.get(row.day);
        dayEntry.uncached += row.uncached + row.cacheWrite;
        dayEntry.cached += row.cached;
        dayEntry.output += row.output;
        dayEntry.totalTokens += row.totalTokens;
        dayEntry.costUsd += row.costUsd;
        dayEntry.records += row.records;
      }
      const key = row.provider + '\0' + row.model;
      let modelEntry = modelMap.get(key);
      if (!modelEntry) {
        modelEntry = {
          provider: row.provider, model: row.model,
          uncached: 0, cached: 0, cacheWrite: 0, output: 0,
          totalTokens: 0, costUsd: 0, records: 0,
        };
        modelMap.set(key, modelEntry);
      }
      modelEntry.uncached += row.uncached;
      modelEntry.cached += row.cached;
      modelEntry.cacheWrite += row.cacheWrite;
      modelEntry.output += row.output;
      modelEntry.totalTokens += row.totalTokens;
      modelEntry.costUsd += row.costUsd;
      modelEntry.records += row.records;
    }
  }
  const inputBase = uncached + cached + cacheWrite;
  const cacheRate = inputBase > 0 ? cached / inputBase : null;
  const models = [...modelMap.values()]
    .sort((a, b) => b.totalTokens - a.totalTokens || b.costUsd - a.costUsd)
    .slice(0, 8)
    .map(entry => {
      const base = entry.uncached + entry.cached + entry.cacheWrite;
      return {
        ...entry,
        share: totalTokens > 0 ? entry.totalTokens / totalTokens : 0,
        cacheRate: base > 0 ? entry.cached / base : null,
      };
    });
  const daily = [...dailyMap.values()].sort((a, b) => a.day.localeCompare(b.day));
  return {
    state: 'ready',
    totalTokens,
    uncached,
    cached,
    cacheWrite,
    output,
    cacheRate,
    costUsd,
    cacheSavingsUsd,
    records,
    sessions,
    daily,
    models,
    environmentCount: ready.length,
  };
}
