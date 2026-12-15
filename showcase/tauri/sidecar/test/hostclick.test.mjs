// The overlay's click-through (showcase/roamies/host.js): a button that appears under a cursor that isn't moving takes
// the click without the mouse having to move first. Regression: "Don't install" needed three presses while the
// reply was still being spoken. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const noop = () => {};
const calls = [], timers = [];
const el = () => new Proxy({ style: {}, setAttribute: noop, addEventListener: noop, focus: noop }, { get: (t, k) => (k in t ? t[k] : noop) });
let over = false; // whether the page has something clickable under the cursor
const window = {
  __TAURI__: { core: { invoke: (cmd, args) => { calls.push([cmd, args]); return Promise.resolve(true); } } },
  Roamie: { ptr: () => over },
};
const ctx = {
  window, Roamie: window.Roamie, navigator: { platform: 'MacIntel' }, performance, Math, JSON, Promise, Set, Map, Array, Object, String, Number, RegExp, Date,
  document: { createElement: el, addEventListener: noop, body: el(), hidden: false },
  addEventListener: noop, setTimeout: noop, clearTimeout: noop, clearInterval: noop, setInterval: (f, ms) => { timers.push([f, ms]); return timers.length; },
  matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, innerWidth: 1512, innerHeight: 982,
};
vm.runInNewContext(fs.readFileSync(new URL('../../../roamies/host.js', import.meta.url), 'utf8'), ctx);
const hot = () => calls.filter(([c]) => c === 'set_hot').map(([, a]) => a.hot);
const tick = () => timers.filter(([, ms]) => ms <= 200).forEach(([f]) => f());

window.__roamiePtr(700, 120, 0);
assert.deepEqual(hot(), [false], 'nothing there: clicks go through');
over = true; // the Allow buttons grow into place under the resting cursor; the shell sends nothing new
tick();
assert.deepEqual(hot(), [false, true], 'the next check makes the window take the click');
tick();
assert.deepEqual(hot(), [false, true], 'no repeat while nothing changes');
over = false; tick();
assert.deepEqual(hot(), [false, true, false], 'and lets clicks through again once it has gone');
console.log('host click-through tests: passed');

// Regression (#108): hiding the Roamie (the summon keys) while it was talking left the voice going.
{
  let hidden = 0, hushed = 0, talking = true;
  const agent = { visible: true, hide: () => { hidden++; agent.visible = false; }, show: () => false, act: noop };
  window.Roamie.tiles = [{ creature: { agent } }];
  window.Roamie.voiceOut = { playing: () => talking, stop: () => { hushed++; talking = false; } };
  calls.length = 0;
  window.__roamieHost({ kind: 'summon' });
  assert.equal(hidden, 1);
  assert.equal(hushed, 1, 'the voice stops');
  assert.ok(calls.some(([c, a]) => c === 'sidecar_send' && a.msg.type === 'menu' && a.msg.id === 'stop'), 'the answer stops too');
  // Not talking: hiding sends no stop.
  agent.visible = true; calls.length = 0;
  window.__roamieHost({ kind: 'summon' });
  assert.ok(!calls.some(([c, a]) => c === 'sidecar_send' && a.msg.id === 'stop'));
  console.log('host hide-stops-voice tests: passed');
}

// Regression (#165): with the capsule on, the summon keys brought the capsule out while a Roamie left by the cursor
// stayed, so both showed. Turning the capsule on sends it away too.
{
  let hidden = 0, hellos = 0;
  const agent = window.Roamie.tiles[0].creature.agent; // host.js keeps the first one it found
  Object.assign(agent, { visible: true, hide: () => { hidden++; agent.visible = false; } });
  window.Roamie.voiceOut = { playing: () => false, stop: noop };
  window.Roamie.notch = { enabled: false, active: false, hello: () => { hellos++; window.Roamie.notch.active = true; }, close: noop };
  window.__roamieHost({ kind: 'notch', on: true });
  assert.equal(hidden, 1, 'turning the capsule on sends the Roamie away');
  agent.visible = true;
  window.__roamieHost({ kind: 'summon' });
  assert.equal(hellos, 1, 'the capsule comes out');
  assert.equal(agent.visible, false, 'and the Roamie goes');
  window.__roamieHost({ kind: 'notch', on: false });
  assert.equal(hidden, 2, 'turning it off leaves the Roamie alone');
  delete window.Roamie.notch;
  console.log('host capsule-summon tests: passed');
}

// The shared poll must notice both a resting cursor and Esc changes, independently.
{
  const R = window.Roamie;
  R.tiles[0].creature.agent.visible = false;
  calls.length = 0;
  tick();
  R.ink = { loose: true };
  over = true; tick(); tick();
  R.ink.loose = false; tick();
  over = false; tick();
  assert.deepEqual(hot(), [true, false]);
  assert.deepEqual(calls.filter(([c]) => c === 'esc_watch').map(([, a]) => a.on), [true, false]);
}

// Esc also cancels between chunks and late events cannot bring the reply back.
{
  const host = window.__roamieHost, agent = (type) => host({ kind: 'agent', e: { type } });
  let closed = 0, stopped = 0, shown = 0, chunks = 0;
  const show = () => shown++;
  window.Roamie.notch = { enabled: true, active: true, speaking: true, begin: noop, close: () => closed++, text: show, fail: show };
  window.Roamie.voiceOut = { playing: () => false, stop: () => stopped++, handle: m => { if (m.pcm) chunks++; } };
  calls.length = 0;
  host({ kind: 'esc' });
  assert.equal(closed, 1); assert.equal(stopped, 1);
  assert.ok(calls.some(([c, a]) => c === 'sidecar_send' && a.msg.id === 'stop' && a.msg.via === 'esc'));
  host({ kind: 'speech', pcm: 'late' });
  assert.equal(chunks, 0);
  host({ kind: 'speech', stop: true });
  agent('start'); host({ kind: 'esc' }); agent('text'); agent('error');
  assert.equal(closed, 2); assert.equal(shown, 0);
  host({ kind: 'speech', stop: true });
  agent('start'); agent('text'); host({ kind: 'speech', pcm: 'next' });
  assert.equal(shown, 1); assert.equal(chunks, 1);
  let trail = false, open = false;
  window.Roamie.tiles[0].creature.agent.cards = { trail: () => trail = true, dismissTrail: () => trail = false };
  Object.assign(window.Roamie.notch, { reset: noop, tool: noop });
  window.Roamie.panel = { open() { open = true; return this; }, append: noop, close: () => open = false };
  agent('trail'); host({ kind: 'agent', e: { type: 'text', text: 'List:\n- One' } });
  assert.ok(open && trail);
  host({ kind: 'summon' }); agent('trail'); agent('done');
  assert.equal(open, false); assert.equal(trail, false);
}
