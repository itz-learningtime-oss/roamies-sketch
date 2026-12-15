// The reminders card's "+N more" (#236): the card is cut to the screen, so the line opens the full list on the
// panel's Commitments tab instead of being dead text. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const ink = read('../../../roamies/ink.js'), sidekick = read('../sidekick.mjs'), panel = read('../../../panel/panel.js');

assert.match(ink, /this\.rows\.filter\(\(r\) => r\.more\)\.map\(\(r\) => \(\{ rect: \[cx, cy \+ r\.y, REM_W, r\.h\], kind: 'more'/, 'the "+N more" row takes clicks');
assert.ok(ink.indexOf("kind: 'more'") < ink.indexOf("kind: 'card', part: REM_PART"), 'before the card body, which would drag it instead');
assert.match(ink, /h\.kind === 'more'\) \{ sfx\('pip'\); remClose\(\); R\.ink\.send\?\.\(\{ type: 'list_all' \}\); \}/, 'a click closes the card and asks for the full list');
assert.match(ink, /\|\| h\.kind === 'more'\) \? 'pointer'/, 'it looks clickable');
assert.match(sidekick, /m\.type === 'list_all'\) openPanel\('memory', 'commits'\)/, 'the sidecar opens Memory on Commitments');
assert.match(sidekick, /tab: panelTab, mtab: panelMtab/, 'the tab rides on the panel state');
assert.match(panel, /if \(m\.state\.mtab === 'facts' \|\| m\.state\.mtab === 'commits'\) ui\.mtab = m\.state\.mtab;/, 'the panel switches to it');
console.log('reminders more tests: passed');
