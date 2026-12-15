import assert from 'node:assert/strict';
import { startup } from './efficiency.mjs';

for (const localFirst of [true, false]) {
  const local = Promise.withResolvers(), catalog = Promise.withResolvers(), ready = Promise.withResolvers();
  const calls = [];
  const app = startup({
    syncLocal() { calls.push('local'); return local.promise; },
    catalogs: { load() { calls.push('catalog'); return catalog.promise; } },
    updateModelPicks() { calls.push('picks'); }, ensureModel() { calls.push('model'); },
    readyAgent() { calls.push('ready'); return ready.promise; }, agent: { warm() { calls.push('warm'); } },
  });
  const start = app.start();
  assert.deepEqual(calls, ['local', 'catalog']);
  (localFirst ? local : catalog).resolve();
  await Promise.resolve();
  assert.equal(calls.length, 2);
  (localFirst ? catalog : local).resolve();
  await start;
  app.warmUp(); app.warmUp(); ready.resolve(); await app.wait();
  assert.deepEqual(calls.slice(2), ['picks', 'model', 'ready', 'warm']);
  app.warmUp(); await app.wait();
  assert.equal(calls.length, 8);
}
let attempts = 0, warms = 0;
const app = startup({ signedIn: new Map(), catalogs: { load() {} }, ensureModel() {},
  readyAgent() { if (++attempts === 1) throw Error('offline'); return attempts === 2 ? 'not ready' : null; },
  agent: { warm() { warms++; } } });
await app.start(); await app.wait();
app.warmUp(); await app.wait();
assert.equal(warms, 0);
app.warmUp(); await app.wait();
assert.equal(warms, 1);
let selected = false;
const failed = startup({ syncLocal() {}, catalogs: { async load() { throw Error('catalog'); } }, ensureModel() { selected = true; } });
await assert.rejects(failed.start(), /catalog/);
assert.equal(selected, false);
