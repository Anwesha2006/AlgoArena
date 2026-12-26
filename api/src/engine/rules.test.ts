import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, delta, eligible } from './rules';
const match = {
  hostId: 'a',
  guestId: 'b',
  startAt: new Date(100),
  deadlineAt: new Date(9000),
  freezeAt: null,
  concededBy: null,
};
const row = (sequence: number, verdict: string, kind = 'submit') => ({
  kind,
  sequence,
  verdict,
  userId: sequence === 1 ? 'a' : 'b',
  receivedAt: new Date(100 + sequence),
});
test('admission has inclusive start and exclusive deadline', () => {
  for (const n of [99, 9000, 9001]) assert.equal(eligible(match, new Date(n)), false);
  for (const n of [100, 8999]) assert.equal(eligible(match, new Date(n)), true);
});
test('earlier receipt wins, queued earlier prevents a winner', () => {
  const b = row(2, 'accepted');
  assert.equal(decide(match, [b, row(1, 'running')], new Date(200))?.status, 'finalizing');
  assert.equal(decide(match, [b, row(1, 'accepted')], new Date(300))?.winnerId, 'a');
  assert.equal(decide(match, [b, row(1, 'wrong_answer')], new Date(300))?.winnerId, 'b');
  assert.equal(decide(match, [b, row(1, 'infra_error')], new Date(300))?.status, 'cancelled');
  assert.equal(decide(match, [row(1, 'accepted'), row(2, 'infra_error')], new Date(300))?.winnerId, 'a');
});
test('official work alone counts and deadline grace is bounded', () => {
  assert.equal(decide(match, [row(1, 'accepted', 'run')], new Date(300)), null);
  assert.equal(decide(match, [], new Date(9000))?.winnerId, null);
  assert.equal(decide(match, [row(1, 'queued')], new Date(68999))?.status, 'finalizing');
  assert.equal(decide(match, [row(1, 'queued')], new Date(69000))?.status, 'cancelled');
});
test('concession respects pending work', () => {
  const state = { ...match, concededBy: 'a' };
  assert.equal(decide(state, [row(1, 'running')], new Date(200))?.status, 'finalizing');
  assert.equal(decide(state, [row(1, 'accepted')], new Date(200))?.winnerId, 'a');
  assert.equal(decide(state, [], new Date(200))?.winnerId, 'b');
});
test('shared K switches after both players finish provisional games', () => {
  assert.equal(delta(1200, 1200, 0, 20, 1), 16);
  assert.equal(delta(1200, 1200, 20, 20, 0), -12);
  assert.equal(delta(1200, 1200, 20, 20, 0.5), 0);
  assert.ok(delta(1100, 1300, 0, 0, 1) > 16);
});
