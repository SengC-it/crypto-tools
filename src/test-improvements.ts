import assert from 'node:assert/strict';
import { getCronAuthStatus, statusCodeForRunResult } from '../api/cron';
import { normalizeTrendParams } from './engines/trend';
import { evaluateSignalOutcome } from './services/outcomes';
import type { Candle, RunResult, Signal } from './types';

function candle(timestamp: number, open: number, high: number, low: number, close: number): Candle {
  return { timestamp, open, high, low, close, volume: 100 };
}

function baseSignal(overrides: Partial<Signal> = {}): Signal {
  return {
    symbol: 'BTC/USDT',
    direction: 'long',
    confidence: 0.6,
    entry_price: 100,
    stop_loss: 95,
    take_profit: 110,
    strategy_name: 'test',
    reason: 'test',
    timeframe: '4h',
    leverage: 1,
    engine_count: 1,
    engine_details: {},
    created_at: new Date(0).toISOString(),
    ...overrides,
  };
}

function testAdxMinCompatibility() {
  const params = normalizeTrendParams({ adx_min: 35 });
  assert.equal(params.adx_threshold, 35, 'legacy adx_min should map to adx_threshold');

  const explicit = normalizeTrendParams({ adx_threshold: 25, adx_min: 35 });
  assert.equal(explicit.adx_threshold, 25, 'explicit adx_threshold should win over adx_min');
}

function testSignalOutcomeTakeProfit() {
  const outcome = evaluateSignalOutcome(baseSignal(), [
    candle(0, 100, 101, 99, 100),
    candle(1, 100, 111, 99, 110),
  ]);

  assert.equal(outcome.status, 'take_profit');
  assert.equal(outcome.exit_price, 110);
  assert.equal(outcome.r_multiple, 2);
}

function testSignalOutcomeStopLossConservativeTieBreak() {
  const outcome = evaluateSignalOutcome(baseSignal(), [
    candle(0, 100, 101, 99, 100),
    candle(1, 100, 111, 94, 100),
  ]);

  assert.equal(outcome.status, 'stop_loss');
  assert.equal(outcome.exit_price, 95);
  assert.equal(outcome.r_multiple, -1);
}

function testCronStatusDoesNotFailCompletedRunsWithNonFatalErrors() {
  const result: RunResult = {
    timestamp: new Date(0).toISOString(),
    signals_generated: 0,
    notifications_sent: 0,
    errors: ['No enabled watchlist items for timeframe 15m'],
    details: [],
  };

  assert.equal(statusCodeForRunResult(result), 200);
}

function testCronRequiresConfiguredSecret() {
  assert.equal(getCronAuthStatus(undefined, undefined), 500);
  assert.equal(getCronAuthStatus('unit-test-secret', undefined), 401);
  assert.equal(getCronAuthStatus('unit-test-secret', 'wrong-secret'), 401);
  assert.equal(getCronAuthStatus('unit-test-secret', 'unit-test-secret'), 200);
}

function run() {
  testAdxMinCompatibility();
  testSignalOutcomeTakeProfit();
  testSignalOutcomeStopLossConservativeTieBreak();
  testCronStatusDoesNotFailCompletedRunsWithNonFatalErrors();
  testCronRequiresConfiguredSecret();
  console.log('Improvement regression tests passed');
}

run();
