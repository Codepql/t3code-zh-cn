import assert from 'node:assert/strict';
import test from 'node:test';
import { readReplyUsage, readTurnHistory } from '../src/enhance/turn-data.mjs';

function fixture() {
  const message = { id: 'message-1', role: 'assistant', streaming: false };
  const item = { type: 'assistant_message', messageId: message.id, providerTurnId: 'turn-1' };
  const turn = {
    id: 'turn-1', status: 'completed',
    tokenUsage: { inputTokens: 9000, outputTokens: 1100 },
    turnTokenUsage: { usageScope: 'main_agent', usageStatus: 'complete', inputTokens: 320, outputTokens: 0, cachedInputTokens: 100 },
  };
  const row = { kind: 'message', showAssistantMeta: true, message, projectedItem: { item, providerTurn: turn } };
  const element = { dataset: { messageId: message.id }, '__reactFiber$test': { return: { memoizedProps: { row } } } };
  return { row, turn, element };
}

test('uses the reported turn, rather than the cumulative snapshot, for reply usage', () => {
  const { element } = fixture();
  assert.deepEqual(readReplyUsage(element), { turnId: 'turn-1', input: 320, output: 0, cached: 100, partial: false });
});

test('only attaches to matching final assistant messages and preserves missing fields', () => {
  const { row, turn, element } = fixture();
  turn.turnTokenUsage.usageStatus = 'partial';
  delete turn.turnTokenUsage.inputTokens;
  assert.deepEqual(readReplyUsage(element), { turnId: 'turn-1', input: null, output: 0, cached: 100, partial: true });
  row.message.streaming = true;
  assert.equal(readReplyUsage(element), null);
  row.message.streaming = false;
  row.showAssistantMeta = false;
  assert.equal(readReplyUsage(element), null);
  row.showAssistantMeta = true;
  row.projectedItem.item.providerTurnId = 'different-turn';
  assert.equal(readReplyUsage(element), null);
  row.projectedItem.item.providerTurnId = turn.id;
  delete turn.turnTokenUsage;
  assert.equal(readReplyUsage(element), null);
});

test('history keeps the last 20 reported turns in timeline order, without duplicate or foreign rows', () => {
  const rows = [];
  for (let i = 1; i <= 22; i++) {
    const { row, turn } = fixture();
    row.message.threadId = 'active';
    turn.id = row.projectedItem.item.providerTurnId = 'turn-' + i;
    turn.completedAt = '2026-12-08T00:' + String(i).padStart(2, '0') + ':00Z';
    turn.turnTokenUsage.inputTokens = i;
    rows.push(row);
  }
  rows.push(rows.at(-1));
  const foreign = fixture().row;
  foreign.message.threadId = 'other';
  rows.push(foreign);
  const history = readTurnHistory(rows, 'active');
  assert.equal(history.length, 20);
  assert.equal(history[0].input, 3);
  assert.equal(history.at(-1).input, 22);
  assert.equal(history.at(-1).completedAt, Date.parse('2026-12-08T00:22:00Z'));
  assert.equal(readTurnHistory(rows, 'unknown'), null);
});
