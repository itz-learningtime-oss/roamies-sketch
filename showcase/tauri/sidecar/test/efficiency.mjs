// Run production sections with fake providers, desktop clocks and a fixed user profile.
import { readFileSync } from 'node:fs';
import { isUserRequest } from '../store.mjs';
import { createHash } from 'node:crypto';
import { Script, runInNewContext } from 'node:vm';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const side = read('../sidekick.mjs');
const section = (a, b) => {
  const start = side.indexOf(a), end = side.indexOf(b, start);
  if (start < 0 || end <= start) throw Error(`Missing ${a}`);
  return side.slice(start, end);
};
const noop = () => {}, blank = () => '';
export function startup(stubs) {
  return runInNewContext(`let running = Promise.resolve(), busy = false;
    ${section('// About to be asked (talk keys', '// The front window, looked up')}
    ({ warmUp, wait: () => running, start: async () => {
      ${section('// Before ensureModel', '// Due commitments turn')}
    } })`, {
    config: { onboarded: true }, signedIn: new Map([['local', true]]), updateModelPicks: noop,
    refreshCatalogs: noop, agent: { warm: noop }, ...stubs,
  });
}
export function conversation(commitmentsText = blank) {
  const config = { allowActions: true, voice: true, autoListen: true };
  const api = runInNewContext(`let lastFactIds, frontNow = 'Front: Notes';
    ${section('const livePrompt =', '// Lite mode (#73')}
    ${section("const LIVE_OPEN =", 'const TZ =')}
    ({ withLive, livePrompt, front: s => frontNow = s, clear: () => liveBlocks.clear() })`, {
    config, createHash, isUserRequest, logLine: noop, pickFacts: () => [], listFacts: () => [], commitmentsText, doneTodayText: blank,
    agents: { liveText: blank }, jobsText: blank, fmtWhen: String, skillIndex: blank, mcp: { liveText: blank },
    liveLine: blank, live: null, lookLine: blank, session: null, nameOfLook: blank, inkLine: blank, focusLine: blank, crewLine: blank,
    userName: 'Alex', PANEL: 'the panel', VOICE_OK: true, voiceReady: () => true, HOTKEYS_OK: true, WAKE_OK: true,
    talkWords: () => 'Option', listenSecs: () => 8, keys: () => ({ write: true, summon: 'F2', list: 'F3', snap: 'F4' }),
    writeWords: () => 'Option', keyWords: String, SNAP_OK: true, CIRCLE_OK: true, HANDS_OK: true,
  });
  return { ...api, config };
}
const core = new Script(read('../../../roamies/core.js')), host = new Script(read('../../../roamies/host.js'));
export function desktop(linux = false) {
  let now = 0, seq = 0, checks = 0, updates = 0, callbacks = 0, shown = false;
  const timers = new Map(), calls = [];
  const timer = (f, ms, interval) => { timers.set(++seq, { f, at: now + ms, interval }); return seq; };
  const el = () => ({ style: {}, addEventListener: noop, setAttribute: noop, appendChild: noop, append: noop, getContext: () => ({}) });
  const page = {
    ROAMIE_LINUX: linux, __TAURI__: { core: { invoke(cmd, args) { calls.push([cmd, args]); return Promise.resolve(true); } } },
    performance: { now: () => now }, matchMedia: () => ({ matches: false }), navigator: { platform: 'MacIntel' },
    document: { createElement: el, addEventListener: noop, body: el() }, location: { search: '' }, URLSearchParams,
    addEventListener: noop, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
    requestAnimationFrame: f => timer(f, 16), setInterval: (f, ms) => timer(f, ms, ms), setTimeout: timer,
    clearTimeout: id => timers.delete(id), clearInterval: id => timers.delete(id),
  };
  page.window = page;
  core.runInNewContext(page);
  const R = page.Roamie;
  const creature = { mover: {}, hidden: true, gone: true, update: () => updates++, prepare: () => null,
    agent: { idle: true, setAuto: noop, hide: () => shown = false, get visible() { checks++; return shown; } } };
  R.register({ create: () => creature });
  R.bootDesktop(el());
  host.runInNewContext(page);
  page.__roamiePtr(12, 45, 0);
  const advance = ms => {
    const end = now + ms;
    for (;;) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      const [id, job] = next;
      now = job.at; callbacks++;
      if (job.interval) job.at += job.interval; else timers.delete(id);
      job.f(now);
    }
    now = end;
    return { updates, checks, callbacks };
  };
  return { R, page, calls, creature, advance, show: () => { shown = true; creature.gone = creature.hidden = false; } };
}
