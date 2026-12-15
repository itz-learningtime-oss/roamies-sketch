import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const { window, document } = parseHTML(read('../../../panel/index.html'));
const panelCss = read('../../../panel/panel.css');
assert.doesNotMatch(panelCss, /\.pane p[^{}]*\{[^}]*white-space:\s*nowrap/, 'release notes and descriptions must wrap');
// Fit all pages above Quit rather than just hiding the scrollbar on a short panel.
assert.match(panelCss, /\.side \{[^}]*overflow: clip/);
assert.match(panelCss, /\.nav \{[^}]*align-items: stretch; gap: 0/);
assert.match(panelCss, /\.nav > li \{[^}]*flex: 1 1 [^;]+; min-height: 0; box-sizing: content-box/);
assert.match(panelCss, /\.navi \{[^}]*height: 100%; min-height: 0/);
const $ = selector => document.querySelector(selector);
const noop = () => {};
window.Element.prototype.scrollIntoView = noop;
window.Element.prototype.getClientRects = () => [];
window.HTMLElement.prototype.focus = function () { document.activeElement = this; };
window.HTMLInputElement.prototype.setSelectionRange = function (start, end) {
  this.selectionStart = start;
  this.selectionEnd = end;
};
const timers = [];
vm.runInNewContext(read('../../../panel/panel.js'), {
  window, document, CSS: { escape: id => id.replaceAll(':', '\\:') }, navigator: { platform: 'MacIntel' },
  URLSearchParams, location: { search: '?many' }, addEventListener: noop,
  requestAnimationFrame: noop, matchMedia: () => ({ matches: true }),
  fetch: async () => ({ json: async () => ({ updates: [] }) }),
  getComputedStyle: () => ({ fontSize: '14px' }), setInterval: noop, clearTimeout: noop,
  setTimeout: (fn, delay) => timers.push({ fn, delay }),
});
const runTimer = delay => {
  const index = timers.findIndex(t => t.delay === delay);
  assert.notEqual(index, -1, `expected a ${delay}ms timer`);
  timers.splice(index, 1)[0].fn();
};
let state;
const deliver = window.__panel;
window.__panel = msg => {
  if (msg.kind === 'state') state = msg.state;
  deliver(msg);
};
runTimer(0);
const refresh = changes => deliver({ kind: 'state', state: { ...state, ...changes } });
const type = text => {
  const input = $('#question');
  input.focus();
  input.value = text;
  input.dispatchEvent(new window.Event('input'));
};
const submit = () => $('.ask-box').dispatchEvent(new window.Event('submit', { cancelable: true }));
const requests = () => timers.filter(t => t.delay === 150).length;
type('   ');
submit();
assert.equal(requests(), 0);
type('my draft');
const composing = $('#question');
composing.setSelectionRange(2, 5);
$('#activity').scrollTop = 53;
refresh({ busy: true });
assert.equal(document.activeElement, $('#question'));
assert.equal($('#question'), composing, 'live refresh keeps the composing input mounted');
assert.equal($('.ask-box button').disabled, true, 'controls still reflect the live state');
assert.equal($('#question').selectionStart, 2);
assert.equal($('#activity').scrollTop, 53);
submit();
assert.equal(requests(), 0);
refresh({ status: { state: 'off', text: 'Not signed in' }, model: null });
submit();
assert.equal($('.navi[aria-current]').dataset.page, 'model');
assert.equal(requests(), 0);
refresh();
$('#nav-home').click();
assert.equal($('#question').value, 'my draft');
submit();
submit();
assert.equal(requests(), 1);
type('next question');
runTimer(150);
assert.equal(state.recent[0].text, 'my draft');
assert.equal($('#question').value, 'next question');
submit();
deliver({ kind: 'asked', id: 2, error: 'Not sent' });
assert.equal($('#question').value, 'next question');
assert.equal($('#note').textContent, 'Not sent');
runTimer(150); // A late acknowledgement must not clear the draft after a failure.
assert.equal($('#question').value, 'next question');
submit();
runTimer(150);
assert.equal($('#question').value, '');
$('#nav-memory').click();
$('#tab-commits').click();
$('#pane-memory .page-body').scrollTop = 74;
refresh();
assert.equal($('#pane-memory .page-body').scrollTop, 74);
assert.equal(document.activeElement, $('#tab-commits'));
$('#nav-home').click();
$('#nav-memory').click();
assert.equal($('#tab-commits').getAttribute('aria-selected'), 'true');
Object.defineProperties(window.HTMLElement.prototype, {
  clientHeight: { configurable: true, get() { return 205; } },
  offsetTop: { configurable: true, get() {
    const prev = this.previousElementSibling;
    return this.tagName === 'LI' && prev ? prev.offsetTop + prev.offsetHeight : 0;
  } },
  offsetHeight: { configurable: true, get() { return this.textContent.includes('Drinks oat') ? 120 : 50; } },
});
$('#tab-facts').click();
assert.equal(document.querySelectorAll('#facts-box li').length, 2);
assert.equal($('#pane-memory .pfoot').previousElementSibling.className, 'page-body');
$('#pane-memory [data-k="facts:next"]').click();
assert.match($('#facts-box').textContent, /Works late/);
$('#pane-memory [data-k="facts:prev"]').click();
assert.match($('#facts-box').textContent, /Prefers short/);
const search = $('#find-facts');
search.focus();
Object.defineProperty($('#pane-memory .page-body'), 'clientHeight', { value: 110 });
refresh();
assert.equal($('#find-facts'), search);
assert.equal(document.querySelectorAll('#facts-box li').length, 1);
$('#nav-shortcuts').click();
const talk = $('[data-k="talk:control+option"]');
assert.equal(talk.getAttribute('aria-label'), 'Control+Option');
assert.equal(talk.querySelector('.cap').textContent, '⌃⌥');
refresh({ tab: 'connections' });
assert.equal($('.navi[aria-current]').dataset.page, 'abilities');
assert.equal($('#tab-connections').getAttribute('aria-selected'), 'true');

// Model pricing belongs in the accessible tooltip, not a second inline description.
$('#nav-speaking').click();
for (const [tts, key] of [['fish', 'fishmodel'], ['gemini', 'geminimodel']]) {
  refresh({ tts, geminiKey: true });
  const model = $(`[data-anim="${tts}-model"]`);
  const selected = model.querySelector(`[data-k^="${key}:"][aria-checked="true"]`);
  assert.match(selected.dataset.tip, /per 100 replies/);
  assert.equal(document.getElementById(selected.getAttribute('aria-describedby')).textContent, selected.dataset.tip);
  const choices = selected.closest('[role="radiogroup"]');
  assert.equal(choices.querySelector('.choice-hint'), null);
  assert.ok(choices.nextElementSibling.matches('.why'));
  assert.doesNotMatch(choices.nextElementSibling.textContent, /per 100 replies/);
}

// Sign-in, progress, update and notification text must stay in their own slots.
const pages = $('#compact-pages');
assert.equal(pages.options.length, document.querySelectorAll('.navi').length);
$('#nav-model').click();
assert.equal(pages.value, 'model');
pages.querySelector('option[value="home"]').selected = true;
pages.dispatchEvent(new window.Event('change'));
assert.equal($('.navi[aria-current]').dataset.page, 'home');
const modelArrow = $('#head-model svg');
const browserPrompt = 'Finish signing in to Claude in your browser…';
refresh({ loggingIn: 'anthropic', status: { state: 'busy', text: browserPrompt }, update: { result: { ok: false } } });
assert.equal($('#now').textContent, 'Use browser');
assert.equal($('#now').dataset.tip, browserPrompt);
assert.equal($('#head-update').textContent, 'Check again');
refresh({ loggingIn: 'anthropic', status: { state: 'busy', text: 'Downloading Claude Code… 100% (140 of 140 MB)' }, update: { installing: true, available: '1.2.3' } });
assert.equal($('#now').textContent, '↓ 100%');
assert.equal($('#head-update').textContent, 'Updating…');
assert.equal($('#head-model svg'), modelArrow);
assert.equal($('#title').textContent, 'Roamies');
assert.match(panelCss, /#status-text, #model-name, #head-update span \{[^}]*white-space: nowrap/);
assert.match(panelCss, /\.arm \{[^}]*align-items: center/);
assert.match(panelCss, /#note \{[^}]*position: absolute/);
deliver({ kind: 'note', text: 'Sign-in failed.', copy: true });
assert.equal($('#note').hidden, false);
$('#note [aria-label="Dismiss message"]').click();
assert.equal($('#note').hidden, true);

// The header switches providers in place, including while the Accounts tab is open.
$('#nav-model').click();
$('#tab-accounts').click();
const picker = $('#model-picker');
assert.deepEqual(Array.from(picker.querySelectorAll('optgroup'), g => g.label), ['Anthropic', 'Gemini']);
const gemini = picker.querySelector('option[value="gemini:gemini-4-neon"]');
refresh({ status: { state: 'busy', text: 'Thinking' } });
assert.equal(picker.querySelector('option[value="gemini:gemini-4-neon"]'), gemini);
picker.querySelector('option[selected]').selected = false;
gemini.selected = true;
picker.dispatchEvent(new window.Event('change'));
assert.equal($('#model-name').textContent, 'Gemini 4 Neon');
assert.equal($('#tab-accounts').getAttribute('aria-selected'), 'true');
$('#tab-default').click();
assert.equal($('select[data-k="model"]').value, 'gemini:gemini-4-neon');
for (const busy of [true, false]) {
  refresh({ busy });
  assert.equal(picker.disabled, busy);
  assert.equal($('select[data-k="model"]').disabled, busy);
}
refresh({ providers: state.providers.map(p => ({ ...p, on: false })), model: null });
assert.equal($('#head-model').hidden, true);
assert.equal($('#head-accounts').hidden, false);
$('#head-accounts').click();
assert.equal($('#tab-accounts').getAttribute('aria-selected'), 'true');

// Exercise the real receiver without starting the desktop sidecar or opening an account.
const handler = read('../sidekick.mjs').match(/function panelAsk\([\s\S]*?\n}/)[0];
const replies = [], queued = [];
const shell = {
  busy: false, queued: 0, loggingIn: null, onboarding: false, barAsk: null,
  send: m => replies.push(m.msg), ensureModel: () => true, whereNow: noop,
  enqueue: text => queued.push(text), openPanel: noop, frontSoon: null,
};
const ask = vm.runInNewContext(`(${handler})`, shell);
for (const text of [null, ' ', 'a'.repeat(2001)]) ask({ id: 1, text });
shell.busy = true;
ask({ id: 2, text: 'busy' });
shell.busy = false;
assert.equal(replies.length, 4);
assert.ok(replies.every(r => r.error));
ask({ id: 3, text: '  hello  ' });
assert.deepEqual(queued, ['hello']);
assert.deepEqual({ ...replies.at(-1) }, { kind: 'asked', id: 3, error: null });
console.log('panel: typed submission, drafts, navigation and live updates passed');
