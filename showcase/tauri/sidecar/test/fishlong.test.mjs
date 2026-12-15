// Fish Audio long replies (#222): past a number of UTF-8 bytes, the rest of a reply goes on in a cheaper model, on a
// second socket that's sent the rest only once the first has sent all its audio. Off unless set.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSpeaker } from '../speaker.mjs';
import { FISH_CHOICES, FISH_LONG_AFTERS } from '../fish.mjs';

// A FishVoice stand-in the test drives by hand.
const made = [];
class FakeVoice {
  constructor(o) { Object.assign(this, o); this.said = []; this.ended = false; this.aborted = false; made.push(this); }
  open() { return this; }
  say(s) { this.said.push(s); }
  end() { this.ended = true; }
  abort() { this.aborted = true; }
  rebind(cbs) { Object.assign(this, cbs); return true; }
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const setup = async ({ acct = { ok: true, credit: 4.5 }, long = { model: 's2.1-pro', after: 20 }, pick = null } = {}) => {
  made.length = 0;
  const out = [], problems = [], logs = [];
  const sp = createSpeaker({ emit: (m) => out.push(m), onProblem: (p) => problems.push(p), log: (k, o) => logs.push([k, o]), FishVoiceImpl: FakeVoice, account: async () => acct, beatPhrases: [], bundled: () => null });
  if (pick) sp.setModel(pick);
  sp.setLong(long);
  sp.setKey('k'); await tick();
  return { sp, out, problems, logs };
};
const pcm = (b) => new Uint8Array([b, 0]);
const audio = (out, id) => out.filter((m) => m.id === id && m.pcm).map((m) => Buffer.from(m.pcm, 'base64')[0]);
const fail = (v, heard = false) => v.onError(Object.assign(new Error('Could not reach Fish Audio'), { heard }));
const LONG = ['Hello there.', 'This one takes it past twenty.']; // 12 bytes, then 30 more: past 20 at the second

{ // The lengths offered, and the long-reply model is a paid pick after the first (cheaper).
  assert.deepEqual(FISH_LONG_AFTERS, [200, 400, 800]);
  assert.ok(FISH_CHOICES[1].perM < FISH_CHOICES[0].perM);
}
{ // Off unless set: a long reply is all in the pick, on one socket, as before.
  const { sp } = await setup({ long: null });
  assert.equal(sp.long, null);
  const r = sp.start();
  for (const s of [...LONG, 'And a third one, longer still than the others.']) r.say(s);
  r.end();
  assert.equal(made.length, 1); assert.equal(made[0].model, 'drama-3');
  assert.equal(made[0].said.length, 3); assert.ok(made[0].ended);
}
{ // setLong takes one of the service's paid models and a length over 0; anything else turns it off.
  const { sp } = await setup();
  assert.deepEqual(sp.long, { model: 's2.1-pro', after: 20 });
  sp.setLong({ model: 's2.1-pro', after: '400' });
  assert.deepEqual(sp.long, { model: 's2.1-pro', after: 400 });
  for (const bad of [null, {}, { model: 's2.1-pro-free', after: 400 }, { model: 'nope', after: 400 }, { model: 's2.1-pro', after: 0 }, { model: 's2.1-pro', after: -5 }, { model: 's2.1-pro', after: 'x' }]) {
    sp.setLong({ model: 's2.1-pro', after: 400 }); sp.setLong(bad);
    assert.equal(sp.long, null, JSON.stringify(bad));
  }
  sp.setLong({ model: 's2.1-pro', after: 400 });
  sp.setProvider('gemini');
  assert.equal(sp.long, null, 'a change of service clears it');
  sp.setLong({ model: 's2.1-pro', after: 400 });
  assert.equal(sp.long, null, "Fish's models aren't Gemini's");
}
{ // A reply up to the length (20 bytes exactly here): all in the pick, on one socket.
  const { sp, out } = await setup();
  const r = sp.start(); r.say('Hi there.'); r.say('Lovely day.'); r.end();
  assert.equal(made.length, 1); assert.equal(made[0].model, 'drama-3'); assert.deepEqual(made[0].said, ['Hi there.', 'Lovely day.']);
  made[0].onAudio(pcm(1)); made[0].onEnd();
  assert.deepEqual(out.at(-1), { kind: 'speech', id: r.id, end: true, chars: 'Hi there. Lovely day.'.length });
}
{ // Past the length: the first socket ends there and the rest goes to a second one in the long-reply model, sent only
  // once the first has sent all its audio, so the two never overlap. One reply id, one end, and the pick is unchanged.
  const { sp, out, logs } = await setup();
  const r = sp.start();
  r.say(LONG[0]); r.say(LONG[1]);
  const [a, b] = made;
  assert.equal(made.length, 2);
  assert.equal(a.model, 'drama-3'); assert.deepEqual(a.said, [LONG[0]]); assert.ok(a.ended, 'the first socket ends at the switch');
  assert.equal(b.model, 's2.1-pro'); assert.deepEqual(b.said, [], 'nothing goes to the second until the first is done');
  r.say('And more.');
  a.onAudio(pcm(1)); a.onAudio(pcm(2));
  assert.deepEqual(b.said, []);
  a.onEnd();
  assert.ok(!out.some((m) => m.end), 'the reply goes on after the first socket ends');
  assert.deepEqual(b.said, [LONG[1], 'And more.']); assert.ok(!b.ended);
  r.say('Last.'); assert.equal(b.said.at(-1), 'Last.');
  r.end(); assert.ok(b.ended);
  b.onAudio(pcm(3)); b.onEnd();
  assert.deepEqual(audio(out, r.id), [1, 2, 3], 'in order, under the one reply id');
  assert.equal(out.filter((m) => m.end).length, 1);
  assert.deepEqual(out.at(-1), { kind: 'speech', id: r.id, end: true, chars: `${LONG.join(' ')} And more. Last.`.length });
  assert.equal(made.length, 2, 'two sockets, no more');
  assert.equal(sp.model, 'drama-3', 'the long-reply model is not a stand-in for the pick');
  assert.ok(logs.some(([k, o]) => k === 'speech_long' && o.id === r.id && o.model === 's2.1-pro' && o.bytes === 12));
  sp.start();
  assert.equal(made.at(-1).model, 'drama-3', 'the next reply starts in the pick again');
}
{ // The reply ends while the first socket is still finishing: the second gets the rest and the end together.
  const { sp, out } = await setup();
  const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]); r.end();
  const [a, b] = made;
  assert.ok(!b.ended);
  a.onEnd();
  assert.deepEqual(b.said, [LONG[1]]); assert.ok(b.ended);
  b.onAudio(pcm(1)); b.onEnd();
  assert.deepEqual(out.at(-1), { kind: 'speech', id: r.id, end: true, chars: LONG.join(' ').length });
}
{ // It counts UTF-8 bytes, which Fish bills by, not characters: 12 characters but 14 bytes is past 12.
  await setup({ long: { model: 's2.1-pro', after: 12 } }).then(({ sp }) => {
    const r = sp.start(); r.say('Héllo.'); r.say('Ça va?');
    assert.equal(made.length, 2); assert.deepEqual(made[0].said, ['Héllo.']);
  });
  await setup({ long: { model: 's2.1-pro', after: 14 } }).then(({ sp }) => {
    const r = sp.start(); r.say('Héllo.'); r.say('Ça va?');
    assert.equal(made.length, 1, '14 bytes is not past 14');
  });
}
{ // A first sentence already past the length: the unused first socket is closed and it's all in the long-reply model.
  const { sp, out } = await setup();
  const r = sp.start(); r.say('This first sentence is over twenty bytes.'); r.say('Then more.'); r.end();
  const [a, b] = made;
  assert.ok(a.aborted); assert.deepEqual(a.said, []);
  assert.equal(b.model, 's2.1-pro'); assert.deepEqual(b.said, ['This first sentence is over twenty bytes.', 'Then more.']); assert.ok(b.ended);
  assert.equal(made.length, 2);
  b.onAudio(pcm(1)); b.onEnd();
  assert.equal(out.at(-1).end, true); assert.equal(sp.model, 'drama-3');
}
{ // A reply started as long (one the app starts itself, when they chose so): in the long-reply model from the start.
  const { sp } = await setup();
  const r = sp.start({ long: true }); r.say(LONG[0]); r.say(LONG[1]); r.end();
  assert.equal(made.length, 1); assert.equal(made[0].model, 's2.1-pro'); assert.deepEqual(made[0].said, LONG);
  made[0].onAudio(pcm(1)); made[0].onEnd();
  assert.equal(sp.model, 'drama-3', 'not a stand-in for the pick');
  sp.setLong(null);
  sp.start({ long: true });
  assert.equal(made.at(-1).model, 'drama-3', 'with long replies off it is a reply like any other');
}
{ // Never up to a pricier model or off the free tier: with S2.1 Pro picked, or no credit, nothing switches.
  for (const o of [{ pick: 's2.1-pro' }, { acct: { ok: true, credit: 0 } }]) {
    const { sp } = await setup(o);
    const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]); r.end();
    sp.start({ long: true });
    assert.deepEqual(made.map((v) => v.model), Array(2).fill(o.pick ?? 's2.1-pro-free'), JSON.stringify(o));
  }
}
{ // Drama 3 failed before any audio and S2.1 Pro stood in: already the cheaper model, so no second socket.
  const { sp } = await setup();
  const r = sp.start(); r.say(LONG[0]);
  await fail(made[0]);
  assert.equal(made[1].model, 's2.1-pro'); assert.deepEqual(made[1].said, [LONG[0]]);
  r.say(LONG[1]); r.end();
  assert.equal(made.length, 2); assert.deepEqual(made[1].said, LONG); assert.ok(made[1].ended);
}
{ // The long-reply socket fails before its audio: retried with just the rest, down to the free tier, never up to Drama 3.
  const { sp, problems } = await setup();
  const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]); r.end();
  const [a, b] = made;
  a.onAudio(pcm(1)); a.onEnd();
  await fail(b);
  const c = made[2];
  assert.equal(c.model, 's2.1-pro-free'); assert.deepEqual(c.said, [LONG[1]]); assert.ok(c.ended);
  await fail(c);
  assert.equal(made.length, 3, 'S2.1 Pro, then the free tier, then no more');
  assert.deepEqual(problems, ['Could not reach Fish Audio']);
  assert.equal(sp.model, 'drama-3');
}
{ // The first socket fails before any audio while the rest waits: retried with its own sentences, then the rest follows.
  const { out } = await setup().then(async (x) => {
    const r = x.sp.start(); r.say(LONG[0]); r.say(LONG[1]); r.end();
    const [a, b] = made;
    await fail(a);
    const a2 = made[2];
    assert.equal(a2.model, 's2.1-pro'); assert.deepEqual(a2.said, [LONG[0]]); assert.ok(a2.ended);
    assert.deepEqual(b.said, []);
    a2.onAudio(pcm(1)); a2.onEnd();
    assert.deepEqual(b.said, [LONG[1]]); assert.ok(b.ended);
    b.onAudio(pcm(2)); b.onEnd();
    assert.deepEqual(audio(x.out, r.id), [1, 2]);
    return x;
  });
  assert.equal(out.at(-1).end, true);
}
{ // The first socket drops after some audio while the rest waits: as before, the rest stays text; the waiting one is closed.
  const { sp, out } = await setup();
  const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]);
  const [a, b] = made;
  a.onAudio(pcm(1));
  await fail(a, true);
  assert.ok(b.aborted); assert.deepEqual(b.said, []);
  assert.deepEqual(out.at(-1), { kind: 'speech', id: r.id, end: true });
  r.say('Ignored.');
  assert.deepEqual(b.said, []); assert.equal(made.length, 2);
}
{ // A new reply (or Stop) while the rest waits closes both sockets, and their late audio is ignored.
  const { sp, out } = await setup();
  const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]);
  const [a, b] = made;
  const r2 = sp.start();
  assert.ok(a.aborted && b.aborted); assert.notEqual(r2.id, r.id);
  const n = out.length;
  a.onAudio(pcm(1)); a.onEnd(); b.onAudio(pcm(2)); b.onEnd();
  assert.equal(out.length, n, 'nothing from the stopped reply');
}
{ // The socket opened while they talked is still used for the start of a long reply.
  const { sp } = await setup();
  sp.prewarm();
  const w = made.at(-1);
  const r = sp.start(); r.say(LONG[0]); r.say(LONG[1]);
  assert.equal(made.length, 2); assert.deepEqual(w.said, [LONG[0]]); assert.equal(made[1].model, 's2.1-pro');
}
{ // The panel's controls send what the sidecar handles; it's off by default and set on the speaker with Fish.
  const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../../../panel/panel.js', import.meta.url), 'utf8');
  assert.match(side, /fishLongModel: null, fishLongAfter: FISH_LONG_AFTERS\[1\], fishLongApp: false,/);
  assert.match(side, /speech\.setModel\(config\.fishModel\); speech\.setLong\(fishLong\(\)\); \}/);
  for (const [sent, handled] of [['act(`fishlong:${x}`)', "id.startsWith('fishlong:')"], ['act(`fishlongafter:${x}`)', "id.startsWith('fishlongafter:')"], ["act('fishlongapp')", "id === 'fishlongapp'"]]) {
    assert.ok(panel.includes(sent), sent); assert.ok(side.includes(handled), handled);
  }
  assert.ok(FISH_LONG_AFTERS.includes(400));
}
console.log('fish long reply tests: passed');
