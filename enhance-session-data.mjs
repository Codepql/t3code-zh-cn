// The 0.1.14 renderer passes the official details-card snapshot to a sibling
// of the composer. Use the committed tree and match both halves of its identity.
export function readSessionUsage(form, readHistory) {
  const marker = Object.keys(form).find(key => key.startsWith('__reactFiber$'));
  const rootOf = fiber => { while (fiber?.return) fiber = fiber.return; return fiber; };
  let fiber = marker && form[marker];
  const root = rootOf(fiber);
  if (root?.stateNode?.current && root.stateNode.current !== root) fiber = fiber.alternate;
  if (!fiber) return null;

  let scope = fiber;
  while (scope && !Object.hasOwn(scope.memoizedProps ?? {}, 'activeThreadId')) scope = scope.return;
  const composer = scope?.memoizedProps;
  if (!composer?.environmentId || !composer.activeThreadId) return null;

  const visited = new Set();
  let remaining = 2500;
  let details, history;
  function matchesTimeline(node) {
    for (let cursor = node; cursor; cursor = cursor.return) {
      const thread = cursor.memoizedProps?.threadDetailRef;
      if (thread) return thread.threadId === composer.activeThreadId && thread.environmentId === composer.environmentId;
    }
    return false;
  }
  for (let parent = scope.return; parent && parent.return && remaining > 0; parent = parent.return) {
    const pending = [parent.child];
    while (pending.length && remaining > 0) {
      const node = pending.pop();
      if (!node) continue;
      if (node.sibling) pending.push(node.sibling);
      if (visited.has(node) || node === scope) continue;
      visited.add(node);
      remaining--;

      const props = node.memoizedProps;
      const usage = props?.usage;
      if (props?.threadId === composer.activeThreadId && props.environmentId === composer.environmentId &&
          usage && Object.hasOwn(usage, 'contextWindow') && Array.isArray(usage.providers)) {
        details ??= usage;
      }
      if (readHistory && history == null && Array.isArray(props?.data) && matchesTimeline(node)) {
        history = readHistory(props.data, composer.activeThreadId);
      }
      if (details && (!readHistory || history != null)) return { ...snapshot(details), history: history ?? [] };
      if (node.child) pending.push(node.child);
    }
  }
  return details ? { ...snapshot(details), history: history ?? [] } : null;

  function snapshot(usage) {
    const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const text = value => typeof value === 'string' && value ? value : null;
    const context = usage.contextWindow ?? {};
    const used = number(context.usedTokens), max = number(context.maxTokens);
    const lastInput = number(context.lastInputTokens), lastCached = number(context.lastCachedInputTokens);
    const input = number(context.inputTokens), cached = number(context.cachedInputTokens);
    const ratio = (part, total) => part !== null && total > 0 && part <= total ? part / total : null;
    const latestRate = ratio(lastCached, lastInput);
    const model = text(usage.model) ?? text(usage.model?.modelId) ?? text(usage.model?.id);
    const provider = usage.providers.find(item => item.instanceId === usage.providerInstanceId);
    const limits = provider?.usageLimits;
    const quota = [];
    if (Array.isArray(limits?.windows) && !limits.needsUsageAccess && !limits.zeroSpendCap) {
      for (const window of limits.windows) {
        if (window.modelIds?.length && !window.modelIds.includes(model)) continue;
        if (window.providerIds?.length && !window.providerIds.includes(provider.driver)) continue;
        const usedPercent = number(window.usedPercent);
        if (usedPercent === null || usedPercent > 100 || !text(window.label)) continue;
        quota.push({
          label: window.label,
          kind: window.kind,
          ...(number(window.windowDurationMins) > 0 ? { durationMinutes: window.windowDurationMins } : {}),
          remaining: (100 - usedPercent) / 100,
          resetsAt: text(window.resetsAt),
        });
      }
    }
    return {
      threadKey: JSON.stringify([composer.environmentId, composer.activeThreadId]),
      model,
      used, max,
      contextRate: used !== null && max > 0 ? Math.min(1, used / max) : null,
      total: number(context.totalProcessedTokens),
      input: lastInput, output: number(context.lastOutputTokens), cached: lastCached,
      cacheRate: latestRate ?? ratio(cached, input),
      cachePeriod: latestRate === null ? '累计' : '最近一轮',
      quota,
      quotaCheckedAt: text(limits?.checkedAt),
    };
  }
}
