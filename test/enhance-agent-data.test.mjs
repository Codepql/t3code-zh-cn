import assert from 'node:assert/strict';
import test from 'node:test';
import { readAgentActivity } from '../src/enhance/agent-data.mjs';

const thread = (id, extra = {}) => ({
  id, environmentId: 'local', projectId: 'project', title: id,
  archivedAt: null, hasPendingApprovals: false, hasPendingUserInput: false, runtime: null, latestRun: null,
  ...extra,
});

function sidebar(rows) {
  const sidebarCache = Array(308);
  sidebarCache[28] = sidebarCache[29] = rows;
  const meta = Array(35);
  meta[24] = new Map([['local', '本机'], ['remote', '远程']]);
  meta[25] = new Map();
  meta[26] = new Map([['local:project', '项目 A']]);
  return { '__reactFiber$test': { return: { updateQueue: { memoCache: { data: [sidebarCache, meta] } } } } };
}

test('activity counts each environment and thread once with waiting taking priority', () => {
  const approval = thread('same', { hasPendingApprovals: true, runtime: { status: 'running' } });
  const result = readAgentActivity(sidebar([
    approval, approval,
    thread('same', { environmentId: 'remote', pendingSubagentRequest: 'user_input' }),
    thread('running', { runtime: { status: 'connecting' } }),
    thread('queued', { latestRun: { status: 'queued' } }),
    thread('archived', { archivedAt: '2026-12-08', hasPendingApprovals: true }),
    thread('completed', { runtime: { status: 'idle' }, latestRun: { status: 'completed' } }),
    thread('waiting', { runtime: { status: 'waiting' } }),
  ]));
  assert.deepEqual(result.counts, { approval: 1, input: 1, active: 1, queued: 1 });
  assert.equal(result.rows.find(row => row.status === 'approval').project, '项目 A');
  assert.equal(result.rows.find(row => row.status === 'input').environment, '远程');
});

test('an empty recognized sidebar differs from an unsupported renderer', () => {
  const empty = readAgentActivity(sidebar([]));
  assert.deepEqual(empty.counts, { approval: 0, input: 0, active: 0, queued: 0 });
  assert.deepEqual(empty.rows, []);
  assert.deepEqual(empty.environments, [{ id: 'local', label: '本机' }, { id: 'remote', label: '远程' }]);
  assert.equal(readAgentActivity({}), null);
});
