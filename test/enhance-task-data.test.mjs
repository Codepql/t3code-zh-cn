import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskBoard, readTaskRows } from '../src/enhance/task-data.mjs';

test('task rows keep status and timing without exposing prompts, webhook details, or workflow results', () => {
  const next = '2026-12-08T12:00:00Z';
  const scheduled = readTaskRows('scheduled', { _tag: 'Success', value: { tasks: [
    { id: 'disabled', title: '停用示例', enabled: false, lastRunStatus: 'failed', prompt: 'private', webhook: { url: 'secret' } },
    { id: 'ready', title: '即将运行', enabled: true, nextRunAt: next, lastRunStatus: 'never' },
  ] } });
  assert.deepEqual(scheduled.rows.map(row => row.id), ['ready', 'disabled']);
  assert.deepEqual(scheduled.rows[0], { id: 'ready', title: '即将运行', status: 'enabled', next, last: null, lastStatus: 'never' });
  assert.equal(scheduled.rows[1].status, 'disabled');
  assert.doesNotMatch(JSON.stringify(scheduled), /private|secret/);
  const workflow = readTaskRows('workflows', { _tag: 'Success', value: { runs: [
    { runId: 'done', status: 'completed', updatedAt: next, result: 'private' },
    { runId: 'waiting', workflow: '构建', status: 'waiting' },
  ] } });
  assert.deepEqual(workflow.rows.map(row => row.id), ['waiting', 'done']);
  assert.doesNotMatch(JSON.stringify(workflow), /private/);
});

test('board unsubscribes both streams and ignores updates or pending imports after closing', async () => {
  const callbacks = new Map(), released = [];
  const board = createTaskBoard(async () => ({
    queries: { scheduledTasksLive: () => 'scheduled', workflowsLive: () => 'workflows' },
    registry: { subscribe(key, callback) { callbacks.set(key, callback); return () => released.push(key); } },
  }), readTaskRows);
  const environments = [{ id: 'local', label: '本机' }];
  assert.equal(board.setEnvironments(environments)[0].scheduled.state, 'loading');
  await new Promise(resolve => setImmediate(resolve));
  callbacks.get('scheduled')({ _tag: 'Success', value: { tasks: [] } });
  callbacks.get('workflows')({ _tag: 'Failure' });
  const [local] = board.setEnvironments(environments);
  assert.deepEqual(local.scheduled, { state: 'ready', rows: [], total: 0 });
  assert.equal(local.workflows.state, 'unavailable');
  board.dispose();
  assert.deepEqual(released, ['scheduled', 'workflows']);
  callbacks.get('scheduled')({ _tag: 'Success', value: { tasks: [{ id: 'stale' }] } });
  board.setEnvironments(environments);
  board.dispose();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(released, ['scheduled', 'workflows']);
});
