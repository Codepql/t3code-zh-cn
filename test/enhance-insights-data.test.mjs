import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateInsights, createInsightsBoard, readUsageSummary } from '../src/enhance/insights-data.mjs';

test('readUsageSummary parses buckets and handles loading/failure states', () => {
  assert.deepEqual(readUsageSummary({ _tag: 'Failure' }), { state: 'unavailable' });
  assert.deepEqual(readUsageSummary({ _tag: 'Initial' }), { state: 'loading' });
  const parsed = readUsageSummary({
    _tag: 'Success',
    value: {
      buckets: [
        {
          day: '2026-12-07',
          provider: 'claude',
          model: 'claude-sonnet-4-5',
          totals: {
            uncachedInputTokens: 1000,
            cachedInputTokens: 3000,
            cacheCreationTokens: 500,
            outputTokens: 600,
            reasoningTokens: 200,
          },
          costUsd: 0.42,
          cacheSavingsUsd: 0.18,
          records: 5,
          sessions: 2,
        },
      ],
    },
  }, ['2026-12-06', '2026-12-07']);
  assert.equal(parsed.state, 'ready');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].totalTokens, 5300);
  assert.equal(parsed.rows[0].output, 800);
  assert.equal(parsed.rows[0].costUsd, 0.42);
});

test('aggregateInsights merges environments, daily series, and model shares', () => {
  const envA = {
    id: 'local',
    label: 'Local',
    summary: readUsageSummary({
      _tag: 'Success',
      value: {
        buckets: [
          {
            day: '2026-12-07',
            provider: 'claude',
            model: 'claude-sonnet-4-5',
            totals: { uncachedInputTokens: 1000, cachedInputTokens: 3000, cacheCreationTokens: 0, outputTokens: 1000, reasoningTokens: 0 },
            costUsd: 1.5,
            cacheSavingsUsd: 0.5,
            records: 4,
            sessions: 1,
          },
        ],
      },
    }, ['2026-12-06', '2026-12-07']),
  };
  const envB = {
    id: 'remote',
    label: 'Remote',
    summary: readUsageSummary({
      _tag: 'Success',
      value: {
        buckets: [
          {
            day: '2026-12-07',
            provider: 'codex',
            model: 'gpt-5',
            totals: { uncachedInputTokens: 2000, cachedInputTokens: 0, cacheCreationTokens: 0, outputTokens: 500, reasoningTokens: 0 },
            costUsd: 0.8,
            cacheSavingsUsd: 0,
            records: 2,
            sessions: 1,
          },
        ],
      },
    }, ['2026-12-06', '2026-12-07']),
  };
  const agg = aggregateInsights([envA, envB]);
  assert.equal(agg.state, 'ready');
  assert.equal(agg.totalTokens, 7500);
  assert.equal(agg.costUsd, 2.3);
  assert.equal(agg.cacheSavingsUsd, 0.5);
  assert.equal(agg.cacheRate, 3000 / 6000);
  assert.equal(agg.daily.length, 2);
  assert.equal(agg.daily[0].totalTokens, 0);
  assert.equal(agg.daily[1].totalTokens, 7500);
  assert.equal(agg.models.length, 2);
  assert.equal(agg.models[0].model, 'claude-sonnet-4-5');
  assert.equal(agg.models[0].share, 5000 / 7500);
  assert.equal(agg.models[0].cacheRate, 0.75);
});

test('createInsightsBoard subscribes to usageSummary, switches 7d/30d, and unsubscribes on dispose', async () => {
  let unsubscribed = 0;
  let capturedInput;
  const registry = {
    subscribe(query, callback) {
      capturedInput = query.input;
      callback({ _tag: 'Success', value: { buckets: [] } });
      return () => { unsubscribed++; };
    },
  };
  const queries = {
    usageSummary(params) { return params; },
  };
  const board = createInsightsBoard(async () => ({ registry, queries }), readUsageSummary);
  const now = new Date(2026, 11, 8);
  board.setEnvironments([{ id: 'local', label: 'Local' }], 7, now);
  await new Promise(resolve => setTimeout(resolve, 10));
  const snapshot = board.setEnvironments([{ id: 'local', label: 'Local' }], 7, now);
  assert.equal(capturedInput.sinceDay, '2026-12-02');
  assert.equal(capturedInput.untilDay, '2026-12-08');
  assert.equal(capturedInput.resolution, 'day');
  assert.equal(snapshot[0].summary.state, 'ready');

  board.setEnvironments([{ id: 'local', label: 'Local' }], 30, now);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(unsubscribed, 1);
  assert.equal(capturedInput.sinceDay, '2026-11-09');
  assert.equal(capturedInput.untilDay, '2026-12-08');

  board.dispose();
  assert.equal(unsubscribed, 2);
});
