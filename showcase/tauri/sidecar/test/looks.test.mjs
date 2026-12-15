import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DEFAULT_VOICE } from '../fish.mjs';

// Every look the app offers has a drawing and its voice; the setup guide offers the same looks.
const src = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const side = src('../sidekick.mjs'), guide = src('../../../onboarding/onboarding.js');
const looks = [...side.slice(side.indexOf('const LOOKS = ['), side.indexOf('];', side.indexOf('const LOOKS = ['))).matchAll(/\['(\w+)', '([^']+)', (DEFAULT_VOICE|'(\w+)')\]/g)];
assert.deepEqual(looks.map((m) => m[1]), ['classic', 'jarvis', 'glayos', 'ultren', 'anime', 'sarah', 'adrian', 'rita']);
const voices = Object.fromEntries(looks.map((m) => [m[1], m[4] ?? null]));
assert.equal(voices.classic, null, 'Roamie uses DEFAULT_VOICE');
assert.equal(DEFAULT_VOICE, '2680da81de8348a68e1f4dbaa79272f1');
assert.equal(voices.jarvis, 'e13fa398a7f445a685316a3de6089ce7');
// Regression: Roamie spoke with JARVIS's voice (the default was JARVIS's ID).
assert.equal(new Set([DEFAULT_VOICE, ...Object.values(voices).filter(Boolean)]).size, 8, 'every look has its own voice');
assert.ok(!/config\.fishVoice\b/.test(side), 'a saved fishVoice (the old JARVIS default) is never used');
assert.equal(voices.anime, 'd8f3b4c1199f4568a767ec54112d2b17');
assert.equal(voices.sarah, '933563129e564b19a115bedd57b7406a');
assert.equal(voices.adrian, 'bf322df2096a46f18c579d0baa36f41d');
assert.equal(voices.rita, '84aadb575ed74e9aa44ba7ab8619d1a1');
assert.equal(voices.ultren, '06cfdb3653a4496983d6ad77f98cc184');
assert.equal(voices.glayos, 'ee885900b0874d12b1c3439d1e56cc95');
for (const [, id, label] of looks) assert.ok(guide.includes(`['${id}', '${label}']`), `the setup guide offers ${label}`);
// Spoken greetings match the setup guide; the Settings header only waves.
{
  const obj = (text, name) => new Function(`return ${text.match(new RegExp(`const ${name} = (\\{[^}]*\\})`))[1]}`)();
  const said = obj(side, 'LOOK_GREETINGS');
  assert.deepEqual(Object.keys(said), looks.map((m) => m[1]), 'a greeting for every look');
  const panel = src('../../../panel/panel.js');
  const react = new Function('avatar', 'state', 'seen', 'quip', `${panel.match(/function react\(\) \{[\s\S]*?\n  \}/)[0]}\nreact();`);
  const seen = {}, lines = [], actions = [];
  const avatar = { setLook(id) { this.look = id; }, setForm() {}, act: (name) => actions.push(name) };
  for (const [i, [, look]] of looks.entries()) {
    react(avatar, { look, status: {}, update: {} }, seen, (line) => lines.push(line));
    assert.equal(avatar.look, look);
    assert.equal(actions.length, i, 'wave only when switching looks');
    assert.deepEqual(lines, [], 'switching looks does not add a header line');
  }
  assert.ok(actions.every((name) => name === 'wave'));
  react(avatar, { look: avatar.look, status: {}, update: { available: '1.2.3' } }, seen, (line) => lines.push(line));
  assert.deepEqual(lines, ['Roamies 1.2.3 is here!'], 'update notices still appear');
  assert.deepEqual(obj(guide, 'LOOK_QUIPS'), said, 'the setup guide shows the spoken greeting');
  const set = side.slice(side.indexOf('function setLook('), side.indexOf('\n}\n', side.indexOf('function setLook(')));
  assert.match(set, /if \(changed && VOICE_ON\(\) && !busy\)/, 'only for a new look, with voice on, and not over a reply');
  assert.match(set, /v\.say\(LOOK_GREETINGS\[l\]\)/);
  // Each talks its own way, in the full prompt and in Lite mode, and the prompt names every look.
  assert.deepEqual(Object.keys(obj(side, 'LOOK_STYLE')), looks.map((m) => m[1]), 'a talking style for every look');
  assert.match(side, /Personality: \$\{LOOK_STYLE\[config\.look\] \?\? LOOK_STYLE\.classic\}/);
  assert.match(side, /style: LOOK_STYLE\[config\.look\]/);
  assert.match(side, /your name and your voice: \$\{LOOKS\.slice\(0, -1\)/);
}

// Check every reaction pixel, including the tail and JARVIS's expanding brackets.
{
  const kit = src('../../../roamies/10-dither.js');
  const reactions = kit.slice(kit.indexOf('const ICONS ='), kit.indexOf('const drawHands ='));
  const make = new Function('gw', 'put', 'form', `const o = { compactReactions: true }, P = 4, L = 4;
    ${reactions}
return { cornerIcon, bubble, icons: Object.keys(ICONS) };`);
  const R = { clamp: (v, a, b) => Math.max(a, Math.min(v, b)) };
  new Function('window', src('../../../roamies/jarvis.js'))({ Roamie: R });
  for (const [gw, gh] of [[50, 37], [52, 38]]) for (const form of ['default', 'small', 'cursor']) {
    const put = (x, y) => assert.ok(x >= 0 && x < gw && y >= 0 && y < gh, `reaction clipped at ${x},${y}`);
    const { cornerIcon, bubble, icons } = make(gw, put, form);
    for (const icon of icons) for (const bob of [0, 1]) {
      bubble(...cornerIcon(icon, false, bob), icon);
      R.jarvis.readout({ put, L: 4 }, ...cornerIcon(icon, true, bob), icon, 1, 3, true);
    }
  }
}

// The characters draw at every size without throwing, inside their area, and the sprites are well formed.
const warns = [];
globalThis.window = { Roamie: {} };
const warn = console.warn; console.warn = (m) => warns.push(m);
new Function(src('../../../roamies/people.js'))();
console.warn = warn;
assert.deepEqual(warns, [], 'every sprite row is half or whole width');
const P = window.Roamie.people;
const th = () => 0.5;
// ken: Ken Kai, on the About page (drawn the same way, though not a look you can pick).
for (const who of ['anime', 'sarah', 'adrian', 'rita', 'ultren', 'glayos', 'ken']) for (const size of ['default', 'small', 'cursor']) for (const state of [{}, { mode: 'talk', voice: 0.9 }, { happy: 1 }, { open: 0 }, { dizzy: 1 }, { sleepy: 1 }, { act: 'hype', actA: 0.2 }, { act: 'upset', actA: 0.1 }]) {
  const cells = [];
  const k = { put: (x, y, l) => { assert.ok(Number.isInteger(x) && Number.isInteger(y) && l >= 0 && l <= 4, `${who} ${size} cell`); cells.push([x, y]); }, L: 4, th };
  const st = { t: 1, mode: null, voice: null, act: null, actA: 0, open: 1, look: [0.5, -0.3], vx: 0, sq: 0, wide: 0, dizzy: 0, happy: 0, sleepy: 0, mouth: null, brow: null, ...state };
  if (size === 'cursor') P[who].cursor(k, 50, 50, 46, 43, st); else P[who].body(k, 50, 50, size === 'small' ? 6.4 : 12.75, st);
  assert.ok(cells.length > 40, `${who} ${size} draws`);
  const span = Math.max(...cells.map(([x]) => x)) - Math.min(...cells.map(([x]) => x));
  assert.ok(span < (size === 'default' ? 40 : 24), `${who} ${size} stays its size (${span})`);
}
assert.ok(!looks.some((m) => m[1] === 'ken'), 'Ken is not a pickable look');
console.log('looks tests: passed');

// Regression: a selected stage canvas showed as a grey box around the Roamie (WebKit tints selected canvases).
assert.match(src('../../../desktop.html'), /canvas \{[^}]*-webkit-user-select: none; user-select: none;[^}]*\}/);

// Regression: after a drawing the Sidekick stopped following the cursor and hopped away from it instead.
{
  const agent = src('../../../roamies/agent.js'), rel = agent.slice(agent.indexOf('async release()'), agent.indexOf('place: (x, y) =>'));
  assert.match(agent, /pen\.follow = !!station\.byCursor/, 'take() remembers whether it was following the cursor');
  assert.match(rel, /if \(pen\.follow && presence\.ptr\) station\.byCursor = presence\.ptr\.slice\(\)/, 'release() goes back to following');
}

// Vector hands read Roamie.glass during the greeting, including outside the desktop overlay.
for (const page of ['panel', 'onboarding']) {
  const html = src(`../../../${page}/index.html`);
  assert.match(html, /roamies\/core\.js[^]*roamies\/glass\.js[^]*roamies\/10-dither\.js/, `${page} loads the drawing palette before the avatar`);
}

// The bubbles, tags and step list draw with glass.js, so the overlay loads it before them.
{
  const page = src('../../../desktop.html'), at = (f) => page.indexOf(`roamies/${f}`);
  assert.ok(at('glass.js') > 0 && at('glass.js') < at('agent.js') && at('glass.js') < at('agent-cards.js'), 'desktop.html loads glass.js before agent.js and agent-cards.js');
}

// Regression: the hands trailed behind the body when it moved fast (they sprang after screen points, not body ones).
{
  const kit = src('../../../roamies/10-dither.js');
  assert.match(kit, /spring\(h\.o, tg\[0\] \* R, tg\[1\] \* R/, 'hands spring in the body\'s own space');
  assert.match(kit, /h\.y = m\.y \+ oy \+ h\.o\.y/, 'and ride its hop once');
  assert.match(kit, /lerp\(sx, bx \+ h\.o\.x, arms\)/, 'hands are drawn from where the body is drawn');
}

// Regression: the cheer (hype) stuttered on the characters: the kit's hop plus one of their own at another rate.
for (const who of ['anime', 'sarah', 'adrian', 'rita', 'ultren', 'glayos']) {
  const tops = new Set();
  for (const actA of [0, 0.1, 0.2, 0.3, 0.45]) {
    let top = Infinity;
    const st = { t: 1, mode: null, voice: null, act: 'hype', actA, open: 1, look: [0, 0], vx: 0, sq: 0, wide: 0, dizzy: 0, happy: 1, sleepy: 0, mouth: null, brow: null };
    P[who].body({ put: (x, y) => { top = Math.min(top, y); }, L: 4, th }, 50, 50, 12.75, st);
    tops.add(top);
  }
  assert.equal(tops.size, 1, `${who} doesn't hop on its own while cheering (the kit moves it)`);
}
// A Fish voice ID the user pasted for a look wins over the look's own (#133), and only through fishVoiceId.
assert.match(side, /const lookVoice = \(\) => config\.fishVoices\?\.\[config\.look\] \?\? \(LOOKS/);
assert.match(side, /const id = raw == null \? null : fishVoiceId\(raw\);/);

// Exercise the desktop vector path, not just the cell fallback used above.
{
  const R = {};
  class Path2D {
    constructor(d) { assert.doesNotMatch(d, /NaN|Infinity|undefined/); this.d = d; }
  }
  for (const file of ['people', 'jarvis']) new Function('window', 'Path2D', src(`../../../roamies/${file}.js`))({ Roamie: R }, Path2D);
  const art = { ...R.people, classic: R.classic, jarvis: R.jarvis };
  for (const size of [88, 44, 26]) {
    const portraits = new Set();
    for (const id of [...looks.map((m) => m[1]), 'ken']) {
      const calls = [];
      function gradient(...args) {
        assert.ok(args.every(Number.isFinite), `${id} ${size} gradient bounds`);
        return { addColorStop(offset, color) { assert.ok(offset >= 0 && offset <= 1 && typeof color === 'string'); } };
      }
      let depth = 0;
      const ctx = { save() { depth++; }, restore() { assert.ok(--depth >= 0); }, createLinearGradient: gradient, createRadialGradient: gradient };
      for (const op of ['arc', 'beginPath', 'clip', 'ellipse', 'fill', 'fillRect', 'lineTo', 'moveTo', 'quadraticCurveTo', 'rotate', 'scale', 'stroke', 'transform', 'translate']) {
        ctx[op] = (...args) => {
          assert.ok(args.every((v) => typeof v !== 'number' || Number.isFinite(v)), `${id} ${size} ${op}`);
          calls.push([op, ...args]);
        };
      }
      for (const state of [{}, { mode: 'talk', voice: 0.9 }, { mode: 'listen', heard: 0.7 }, { mode: 'think', reduced: true }, { act: 'wave', actA: 0.4 }, { open: 0 }, { dizzy: 1 }, { sleepy: 1 }, { mouth: 'frown', brow: 'angry' }]) {
        const st = { t: 1, spin: 0, dt: 1 / 60, look: [0.2, -0.3], open: 1, happy: 0, wide: 0, dizzy: 0, sleepy: 0, speed: 0, vx: 0, sq: 0, ...state };
        calls.length = 0;
        if (size === 26) art[id].cursor({ ctx }, 50, 50, 38, 38, st);
        else art[id].body({ ctx }, 50, 50, size / 2, st);
        assert.equal(depth, 0, `${id} restores the canvas`);
        assert.ok(calls.some(([op]) => op === 'fill' || op === 'stroke'), `${id} ${size} draws`);
        if (Object.keys(state).length === 0 && id !== 'ken') portraits.add(JSON.stringify(calls));
      }
    }
    assert.equal(portraits.size, looks.length, `distinct art for all looks at ${size}px`);
  }
}
