import assert from 'node:assert/strict';
import test from 'node:test';
import { readSessionUsage } from '../src/enhance/session-data.mjs';

function renderer() {
  const root = { stateNode: {} };
  root.stateNode.current = root;
  const route = { return: root };
  const composer = { return: route, memoizedProps: { activeThreadId: 'first', environmentId: 'local' } };
  route.child = composer;
  const form = { '__reactFiber$test': { return: composer } };
  function details(threadId, environmentId, usage) {
    const previous = composer.sibling;
    return composer.sibling = { return: route, sibling: previous, memoizedProps: { threadId, environmentId, usage } };
  }
  return { form, composer, details };
}

test('reads the matching thread and environment, and switches without retaining previous usage', () => {
  const { form, composer, details } = renderer();
  const usage = (usedTokens, totalProcessedTokens) => ({
    model: 'codex-model',
    contextWindow: { usedTokens, maxTokens: 1000, totalProcessedTokens, lastInputTokens: 400, lastCachedInputTokens: 100, lastOutputTokens: 20 },
    providers: [],
  });
  details('first', 'local', usage(340, 1700));
  details('second', 'local', usage(0, 0));
  details('first', 'remote', usage(900, 9999));
  const first = readSessionUsage(form);
  assert.equal(first.contextRate, 0.34);
  assert.equal(first.total, 1700);
  assert.equal(first.cacheRate, 0.25);
  assert.equal(first.cachePeriod, '最近一轮');
  assert.equal(first.output, 20);
  composer.memoizedProps.activeThreadId = 'second';
  assert.equal(readSessionUsage(form).total, 0);
  composer.memoizedProps.activeThreadId = 'unloaded';
  assert.equal(readSessionUsage(form), null);
});

test('keeps missing metrics missing and excludes quotas scoped to a different model', () => {
  const { form, details } = renderer();
  const limits = { windows: [
    { kind: 'weekly', label: 'Weekly', usedPercent: 12 },
    { kind: 'session', label: 'Other model', modelIds: ['other'], usedPercent: 50 },
  ] };
  details('first', 'local', {
    providerInstanceId: 'selected', model: 'codex-model',
    contextWindow: { usedTokens: 800, lastInputTokens: 100, lastCachedInputTokens: 101 },
    providers: [{ instanceId: 'selected', usageLimits: limits }],
  });
  const value = readSessionUsage(form);
  assert.equal(value.used, 800);
  assert.equal(value.contextRate, null);
  assert.equal(value.total, null);
  assert.equal(value.cacheRate, null);
  assert.deepEqual(value.quota, [{ kind: 'weekly', label: 'Weekly', remaining: 0.88, resetsAt: null }]);
});

test('history comes from the timeline of the active thread and environment', () => {
  const { form, details } = renderer();
  const thread = details('first', 'local', { contextWindow: null, providers: [] });
  const timeline = (environmentId, label) => {
    const fiber = { memoizedProps: { threadDetailRef: { threadId: 'first', environmentId } }, return: thread, sibling: thread.child };
    fiber.child = { memoizedProps: { data: [label] }, return: fiber };
    thread.child = fiber;
  };
  timeline('local', 'active');
  timeline('remote', 'foreign');
  assert.deepEqual(readSessionUsage(form, rows => rows).history, ['active']);
  assert.deepEqual(readSessionUsage(form).history, []);
});
