import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextRestartWait } from '../frontend/src/gatewayRestart.js';

const idle = { sawHealthDown: false };
const requestedAt = 1700000000;

test('old process still up is not ready', () => {
  const next = nextRestartWait(idle, { ok: true, restart_pending: false, restarted_at: 0 }, requestedAt);
  assert.equal(next.ready, false);
  assert.equal(next.sawHealthDown, false);
});

test('stamp still present is not treated as the process having stopped', () => {
  const next = nextRestartWait(idle, { ok: true, restart_pending: true, restarted_at: 0 }, requestedAt);
  assert.equal(next.ready, false);
  assert.equal(next.sawHealthDown, false);
});

test('health down then up is ready without a finish marker', () => {
  const down = nextRestartWait(idle, { ok: false, restart_pending: true, restarted_at: 0 }, requestedAt);
  assert.equal(down.sawHealthDown, true);
  assert.equal(down.ready, false);
  const back = nextRestartWait(down, { ok: true, restart_pending: false, restarted_at: 0 }, requestedAt);
  assert.equal(back.ready, true);
});

test('finish marker is ready once the stamp is gone', () => {
  const next = nextRestartWait(
    idle,
    { ok: true, restart_pending: false, restarted_at: requestedAt },
    requestedAt,
  );
  assert.equal(next.ready, true);
  assert.equal(next.sawHealthDown, false);
});

test('finish marker while the stamp remains is not ready', () => {
  const next = nextRestartWait(
    idle,
    { ok: true, restart_pending: true, restarted_at: requestedAt + 5 },
    requestedAt,
  );
  assert.equal(next.ready, false);
});

test('an older finish marker is not this restart', () => {
  const next = nextRestartWait(
    idle,
    { ok: true, restart_pending: false, restarted_at: requestedAt - 1 },
    requestedAt,
  );
  assert.equal(next.ready, false);
});

test('a failed status poll is ignored', () => {
  const next = nextRestartWait(idle, null, requestedAt);
  assert.deepEqual(next, { sawHealthDown: false, ready: false });
});

test('clearing the stamp before the process stops is not ready', () => {
  const pending = nextRestartWait(idle, { ok: true, restart_pending: true, restarted_at: 0 }, requestedAt);
  const cleared = nextRestartWait(pending, { ok: true, restart_pending: false, restarted_at: 0 }, requestedAt);
  assert.equal(cleared.ready, false);
  assert.equal(cleared.sawHealthDown, false);
});

test('a status body without ok is not health-down', () => {
  const next = nextRestartWait(idle, { restart_pending: false }, requestedAt);
  assert.equal(next.sawHealthDown, false);
  assert.equal(next.ready, false);
});
