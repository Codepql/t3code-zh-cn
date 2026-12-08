// Only the final, non-streaming assistant row receives its provider turn's
// reported totals. A thread snapshot describes a different time window.
export function readReplyUsage(element, readTurn = readCompletedTurn) {
  const marker = Object.keys(element).find(key => key.startsWith('__reactFiber$'));
  const start = marker && element[marker];
  const rootOf = fiber => { while (fiber?.return) fiber = fiber.return; return fiber; };
  const root = rootOf(start);
  let fiber = root?.stateNode?.current && root.stateNode.current !== root ? start.alternate : start;
  const messageId = element.dataset.messageId;
  for (let depth = 0; messageId && fiber && depth < 8; depth++, fiber = fiber.return) {
    const row = fiber.memoizedProps?.row;
    if (row?.kind !== 'message' || row.message?.id !== messageId) continue;
    return readTurn(row);
  }
  return null;
}

export function readCompletedTurn(row) {
  const message = row?.message;
  if (row?.kind !== 'message' || !message?.id || message.role !== 'assistant' ||
      message.streaming !== false || row.showAssistantMeta !== true) return null;
  const item = row.projectedItem?.item, turn = row.projectedItem?.providerTurn;
  if (!turn?.id || item?.type !== 'assistant_message' || item.messageId !== message.id ||
      item.providerTurnId !== turn.id || turn.status !== 'completed') return null;
  const usage = turn.turnTokenUsage;
  if (usage?.usageScope !== 'main_agent' || !['complete', 'partial'].includes(usage.usageStatus)) return null;
  const count = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const input = count(usage.inputTokens), output = count(usage.outputTokens), cached = count(usage.cachedInputTokens);
  if (input === null && output === null && cached === null) return null;
  return { turnId: turn.id, input, output, cached, partial: usage.usageStatus === 'partial' };
}

export function readTurnHistory(rows, threadId, readTurn = readCompletedTurn) {
  if (!Array.isArray(rows)) return null;
  const latest = [], seen = new Set();
  let matched = false;
  for (let i = rows.length - 1; i >= 0 && latest.length < 20; i--) {
    const row = rows[i];
    if (row?.kind !== 'message' || row.message?.threadId !== threadId) continue;
    matched = true;
    const usage = readTurn(row);
    if (!usage || seen.has(usage.turnId)) continue;
    seen.add(usage.turnId);
    const timestamp = Date.parse(row.projectedItem.providerTurn.completedAt ?? row.message.createdAt);
    latest.push({ ...usage, completedAt: Number.isFinite(timestamp) ? timestamp : null });
  }
  return matched ? latest.reverse() : null;
}
