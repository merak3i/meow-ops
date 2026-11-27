import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSessionLines, classifyCatType } from '../parse-session.mjs';

const SID = '11111111-2222-3333-4444-555555555555';

function lines(arr) { return arr.map((o) => JSON.stringify(o)); }

test('aggregates tokens, prices the model, classifies, and clamps duration', () => {
  const input = lines([
    { sessionId: SID, type: 'user', timestamp: '2026-06-01T10:00:00.000Z',
      cwd: '/Users/x/repos/myapp', gitBranch: 'main',
      message: { role: 'user', content: 'fix the failing billing webhook test' } },
    { sessionId: SID, type: 'assistant', timestamp: '2026-06-01T10:00:30.000Z',
      message: { model: 'claude-sonnet-4-6', usage: { input_tokens: 1000, output_tokens: 500,
        cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
        content: [{ type: 'tool_use', name: 'Edit' }, { type: 'tool_use', name: 'Write' }] } },
    { sessionId: SID, type: 'assistant', timestamp: '2026-06-01T10:01:00.000Z',
      message: { model: 'claude-sonnet-4-6', usage: { input_tokens: 200, output_tokens: 100 },
        content: [{ type: 'tool_use', name: 'Edit' }] } },
  ]);
  const [s] = parseSessionLines(input, '-Users-x-repos-myapp');
  assert.ok(s);
  assert.equal(s.input_tokens, 1200);
  assert.equal(s.output_tokens, 600);
  assert.equal(s.total_tokens, 1800);
  // sonnet: input 3, output 15 per 1M → 1200*3/1e6 + 600*15/1e6 = 0.0036 + 0.009
  assert.equal(s.estimated_cost_usd, 0.0126);
  assert.equal(s.pricing_source, 'exact');
  assert.equal(s.cat_type, 'builder'); // Edit+Write dominate
  assert.equal(s.duration_seconds, 60);
  assert.equal(s.first_user_message, 'fix the failing billing webhook test');
});

test('a malformed line is skipped, not fatal', () => {
  const input = [
    '{ this is not valid json',
    JSON.stringify({ sessionId: SID, type: 'user', timestamp: '2026-06-01T10:00:00.000Z',
      message: { content: 'hello' } }),
    JSON.stringify({ sessionId: SID, type: 'assistant', timestamp: '2026-06-01T10:00:10.000Z',
      message: { model: 'claude-haiku-4-5-20251001', usage: { input_tokens: 10, output_tokens: 5 }, content: [] } }),
  ];
  const out = parseSessionLines(input, 'proj');
  assert.equal(out.length, 1);
  assert.equal(out[0].input_tokens, 10);
});

test('classifyCatType: empty tools → ghost', () => {
  assert.equal(classifyCatType({}), 'ghost');
  assert.equal(classifyCatType({ Read: 8, Grep: 3 }), 'detective');
});

test('one API message logged as several content-block lines counts once', () => {
  const block = (type, output) => ({ sessionId: SID, type: 'assistant', requestId: 'req_1', timestamp: '2026-11-27T10:00:01.000Z',
    message: { id: 'msg_1', model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: output, cache_creation_input_tokens: 2000, cache_read_input_tokens: 50000 }, content: [{ type }] } });
  const [s] = parseSessionLines(lines([
    { sessionId: SID, type: 'user', timestamp: '2026-11-27T10:00:00.000Z', message: { content: 'hi' } },
    block('thinking', 40), block('text', 120), block('tool_use', 120),
  ]), 'proj');
  assert.equal(s.output_tokens, 120);
  assert.equal(s.cache_read_tokens, 50000);
  assert.equal(s.total_tokens, 10 + 120 + 2000 + 50000);
  assert.equal(s.estimated_cost_usd, parseFloat(((10 * 4 + 120 * 20 + 2000 * 5 + 50000 * 0.2) / 1e6).toFixed(6)));
  assert.equal('message_ledger' in s, false);
});

test('a session mixing models prices each message at its own rate', () => {
  const msg = (id, model, input) => ({ sessionId: SID, type: 'assistant', requestId: id, timestamp: '2026-11-27T10:00:01.000Z',
    message: { id, model, usage: { input_tokens: input, output_tokens: 0 }, content: [] } });
  const [s] = parseSessionLines(lines([msg('a', 'claude-opus-5-5', 1e6), msg('b', 'claude-haiku-4-5-20251001', 2e6), msg('c', '<synthetic>', 9e6)]), 'proj');
  assert.equal(s.input_tokens, 3e6);
  assert.equal(s.estimated_cost_usd, 4 + 2);
  assert.equal(s.model, 'claude-haiku-4-5-20251001');
  assert.deepEqual(s.models.sort(), ['claude-haiku-4-5-20251001', 'claude-opus-5-5']);
  assert.equal(s.pricing_source, 'exact');
});

test('a message repeated in a resumed file is counted once across files', async () => {
  const { dedupeClaudeMessages } = await import('../parse-session.mjs');
  const one = { input_tokens: 100, output_tokens: 10, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 110, estimated_cost_usd: 0.1, started_at: '2026-11-01', message_ledger: [['m1:r1', 100, 10, 0, 0, 0.1, 0]] };
  const two = { input_tokens: 150, output_tokens: 15, cache_creation_tokens: 0, cache_read_tokens: 0, total_tokens: 165, estimated_cost_usd: 0.15, started_at: '2026-11-02', message_ledger: [['m1:r1', 100, 10, 0, 0, 0.1, 0], ['m2:r2', 50, 5, 0, 0, 0.05, 0]] };
  assert.equal(dedupeClaudeMessages([two, one]), 1);
  assert.equal(one.total_tokens, 110);
  assert.equal(two.total_tokens, 55);
  assert.equal(two.estimated_cost_usd, 0.05);
  assert.equal('message_ledger' in two, false);
});
