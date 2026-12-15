import assert from 'node:assert/strict';
import { desktop } from './efficiency.mjs';

for (const platform of [false, 'x11', 'wayland']) {
  const { R, advance, show, page, calls, creature } = desktop(platform);
  const settled = advance(500);
  assert.ok(settled.updates > 0);
  assert.equal(advance(4000).updates, settled.updates);
  assert.equal(R.hitBox(), null);
  const esc = () => calls.filter(([c]) => c === 'esc_watch').map(([, a]) => a.on);
  assert.deepEqual(esc(), [false]);
  creature.agent.idle = false;
  assert.ok(advance(500).updates >= settled.updates + 4, 'closing work continues');
  creature.agent.idle = true;
  const idle = advance(500);
  page.__roamiePtr(83, 97, 5500);
  assert.ok(advance(250).updates > idle.updates);
  assert.equal(R.tiles[0].env.mouse.x, 83);
  const asleep = advance(300);
  show(); R.wake(); R.wake();
  assert.equal(advance(16).updates, asleep.updates + 1, 'one frame on immediate wake');
  advance(120);
  assert.deepEqual(esc(), [false, true]);
  page.__roamieHost({ kind: 'esc' });
  advance(120);
  assert.deepEqual(esc(), [false, true, false]);
  creature.gone = creature.hidden = true;
  advance(500);
  if (platform) {
    const shapes = () => calls.filter(([c]) => c === 'set_hit_rects').map(([, a]) => [...a.rects]);
    R.inkRects = () => [[21, 37, 42, 50]];
    advance(120);
    assert.deepEqual(shapes().at(-1), [13, 29, 58, 66]);
    const n = shapes().length;
    advance(2100);
    assert.equal(shapes().length, n + 1, 'refreshes unchanged regions');
    R.inkRects = () => [];
    advance(120);
    assert.deepEqual(shapes().at(-1), []);
  }
  const before = advance(500);
  show();
  assert.ok(advance(120).updates > before.updates, 'local appearance without a host message');
}
