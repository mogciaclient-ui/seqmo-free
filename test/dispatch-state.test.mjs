import test from 'node:test';
import assert from 'node:assert/strict';
import { failQueuedScan } from '../lib/db.mjs';

function database(row) {
  const updates = [];
  const ref = {};
  return {
    updates,
    collection(name) {
      assert.equal(name, 'seqmo_scans');
      return { doc: () => ref };
    },
    runTransaction: (run) => run({
      get: async () => ({ data: () => row }),
      update: (target, change) => { assert.equal(target, ref); updates.push(change); },
    }),
  };
}

test('dispatch failure ends a queued scan and removes it from the worker queue', async () => {
  const db = database({ state: 'queued', queuedAt: 100 });
  assert.equal(await failQueuedScan('scan', 'Start failed', Infinity, db), true);
  assert.equal(db.updates[0].state, 'failed');
  assert.equal(db.updates[0].error, 'Start failed');
  assert.ok(db.updates[0].queuedAt);
});

test('dispatch failure never overwrites a scan already claimed or finished by a worker', async () => {
  for (const state of ['running', 'completed', 'cancelled', 'failed', undefined]) {
    const db = database(state ? { state, queuedAt: 100 } : undefined);
    assert.equal(await failQueuedScan('scan', 'Start failed', Infinity, db), false);
    assert.deepEqual(db.updates, []);
  }
});

test('queue timeout rechecks the current timestamp inside the transaction', async () => {
  const fresh = database({ state: 'queued', queuedAt: 101 });
  assert.equal(await failQueuedScan('scan', 'Timed out', 100, fresh), false);
  assert.deepEqual(fresh.updates, []);
  const expired = database({ state: 'queued', queuedAt: 100 });
  assert.equal(await failQueuedScan('scan', 'Timed out', 100, expired), true);
});
