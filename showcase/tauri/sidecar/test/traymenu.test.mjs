// The tray icon's menu (traymenu.mjs): asking first, the panel and the update next, housekeeping last; Stop only
// while something runs. Run: npm test
import assert from 'node:assert/strict';
import { menuItems } from '../traymenu.mjs';

const ids = (items) => items.map((i) => (i.sep ? '-' : i.id));
const keys = { summon: 'Control+Option+S', snap: 'Control+Option+A' };

const idle = menuItems({ look: 'JARVIS', model: 'Claude Sonnet 4.6', snap: true, keys, mac: true });
assert.deepEqual(ids(idle), ['status', '-', 'ask', 'snap', 'show', '-', 'panel', '-', 'diagnostics', 'quit'], 'grouped, and no Stop while idle');
assert.equal(idle[0].label, 'JARVIS is ready · Claude Sonnet 4.6');
assert.equal(idle[0].enabled, false, 'the status line is not a button');
assert.equal(idle.find((i) => i.id === 'show').accel, 'Control+Option+S');
assert.equal(idle.find((i) => i.id === 'quit').accel, 'CmdOrCtrl+Q', 'the Mac shows ⌘Q');

const busy = menuItems({ look: 'JARVIS', model: 'Claude Sonnet 4.6', busy: true });
assert.deepEqual(ids(busy), ['status', '-', 'ask', 'show', 'stop', '-', 'panel', '-', 'diagnostics', 'quit'], 'Stop appears while it works');
assert.equal(busy[0].label, 'JARVIS is working…');
assert.equal(busy.find((i) => i.id === 'ask').enabled, false);
assert.ok(!busy.some((i) => i.accel), 'no key equivalents off the Mac, nor hotkeys the system refused');

assert.equal(menuItems({ look: 'Roamie' })[0].label, 'Not signed in');
assert.equal(menuItems({ look: 'Roamie', loggingIn: 'Anthropic' })[0].label, 'Signing in to Anthropic…');

const upd = (u) => menuItems({ look: 'JARVIS', model: 'x', update: u }).find((i) => i.id === 'install_update');
assert.equal(upd({}), undefined, 'no update, no item');
assert.deepEqual([upd({ available: '0.9.1' }).label, upd({ available: '0.9.1' }).enabled], ['Update to 0.9.1 and Restart', true]);
assert.deepEqual([upd({ available: '0.9.1', installing: true }).label, upd({ available: '0.9.1', installing: true }).enabled], ['Updating to 0.9.1…', false]);
assert.equal(upd({ available: '0.9.1', page: true }).label, 'Get Roamies 0.9.1…');
{
  const all = ids(menuItems({ look: 'JARVIS', model: 'x', update: { available: '0.9.1' } })), at = all.indexOf('panel');
  assert.deepEqual(all.slice(at - 1, at + 3), ['-', 'panel', 'install_update', '-'], 'the update sits with the panel');
}
console.log('tray menu tests: passed');
