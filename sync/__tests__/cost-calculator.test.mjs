import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCost, calculateCostDetailed, normalizeModelId, resolvePricing, isKnownModel } from '../cost-calculator.mjs';

test('exact table key resolves as exact', () => {
  const r = resolvePricing('gpt-4o');
  assert.equal(r.source, 'exact');
  assert.equal(r.key, 'gpt-4o');
});

test('future versions cannot borrow a family price', () => {
  assert.equal(resolvePricing('claude-opus-9-9').source, 'unknown');
  assert.equal(resolvePricing('claude-sonnet-9-9-20990101').source, 'unknown');
  assert.equal(resolvePricing('gpt-5-codex').source, 'unknown');
  assert.equal(resolvePricing('gpt-6-luna-pro').source, 'unknown');
});

test('snapshot, provider and context spellings resolve to the same row', () => {
  assert.equal(normalizeModelId('claude-sonnet-4-5-20250929'), 'claude-sonnet-4-5');
  assert.equal(resolvePricing('claude-sonnet-4-5-20250929').key, 'claude-sonnet-4-5');
  assert.equal(resolvePricing('claude-opus-4-6[1m]').key, 'claude-opus-4-6');
  assert.equal(resolvePricing('anthropic/claude-opus-5.5').key, 'claude-opus-5-5');
  assert.equal(resolvePricing('us.anthropic.claude-haiku-4-5-20251001-v1:0').key, 'claude-haiku-4-5');
  assert.equal(resolvePricing('gpt-5.5-2026-04-23').key, 'gpt-5.5');
  assert.equal(resolvePricing('openai/gpt-6-luna').key, 'gpt-6-luna');
});

test('current rows match the official price pages', () => {
  assert.equal(calculateCost('claude-opus-5-5', 1e6, 1e6, 1e6, 1e6), 4 + 20 + 5 + 0.2);
  assert.equal(calculateCost('claude-opus-4-6', 1e6, 0), 5);
  assert.equal(calculateCost('gpt-5.5', 1e6, 1e6, 0, 1e6), 5 + 30 + 0.5);
});

test('Haiku 5.5 long-prompt rate applies per request only', () => {
  assert.equal(calculateCost('claude-haiku-5-5', 1e6, 0), 0.1);
  assert.equal(calculateCostDetailed('claude-haiku-5-5', 50_000, 0, 0, 60_000, { perRequest: true }).cost, parseFloat((0.05 * 0.5 + 0.06 * 0.05).toFixed(6)));
  assert.equal(calculateCostDetailed('claude-haiku-5-5', 50_000, 0, 0, 40_000, { perRequest: true }).cost, parseFloat((0.05 * 0.1 + 0.04 * 0.01).toFixed(6)));
});

test('unknown model is FLAGGED, not silently priced as Sonnet', () => {
  const r = resolvePricing('totally-made-up-model-v9');
  assert.equal(r.source, 'unknown');
  assert.equal(isKnownModel('totally-made-up-model-v9'), false);
  const { cost, pricingSource } = calculateCostDetailed('totally-made-up-model-v9', 1_000_000, 0);
  assert.equal(pricingSource, 'unknown');
  assert.equal(cost, null);
});

test('the bare "flash" catch-all no longer mis-prices gemini-1.5-flash', () => {
  // Regression: includes("flash") used to swallow 1.5-flash and price it as
  // 2.0-flash (input 0.10 vs 0.075). Now each Gemini tier matches its own row.
  const r15 = resolvePricing('gemini-1.5-flash');
  assert.equal(r15.key, 'gemini-1.5-flash');
  assert.equal(resolvePricing('gemini-2.5-flash').key, 'gemini-2.5-flash');
  assert.equal(resolvePricing('gemini-3-pro').key, 'gemini-3-pro');
});

test('negative and NaN tokens are clamped to 0 — never poison a sum', () => {
  assert.equal(calculateCost('gpt-4o', -100, -50), 0);
  assert.equal(calculateCost('gpt-4o', NaN, 1000), parseFloat(((1000 / 1e6) * 10).toFixed(6)));
  assert.ok(Number.isFinite(calculateCost('gpt-4o', Infinity, 0)));
});

test('cost math is correct for a known model', () => {
  // gpt-4o: input 2.5, output 10 per 1M
  const cost = calculateCost('gpt-4o', 1_000_000, 1_000_000);
  assert.equal(cost, 12.5);
});
