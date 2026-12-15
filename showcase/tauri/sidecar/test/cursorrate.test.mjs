// Beside the cursor (the default display): a reply that did something can be rated there too, and an error doesn't
// look like an answer. Before, host.js sent the rating only to the capsule, and errors had the reply's teal edge.
// Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../../../roamies/${f}`, import.meta.url), 'utf8');
const host = read('host.js'), agent = read('agent.js');
const done = host.slice(host.indexOf("case 'done': {"), host.indexOf("case 'error':"));
assert.match(done, /if \(notchOn\(\)\) N\(\)\.done\(\{ speech: e\.speech, \.\.\.\(onRate \? \{ rate: onRate \} : \{\}\) \}\);/, 'the capsule still gets the rating');
assert.match(done, /else if \(onRate && inBubble\) a\.rate\?\.\(onRate\);/, 'with the capsule off, the bubble gets it');
assert.match(done, /const inBubble = !research;[^]*research = waveTurn = false;/, 'checked before the research card is let go');
assert.match(host, /a\.say\(e\.message, \{ mood: 'concerned', tone: 'error' \}\)/, 'an error is said in the error tone');
assert.match(agent, /rate: \(onRate\) => \{\s*if \(!b \|\| b\.kind !== 'speech' \|\| b\.closing \|\| b\.ghost \|\| b\.input \|\| !b\.text\) return false;/, 'only under a reply on show');
assert.match(agent, /G\.chrome\(ctx, f\.x, f\.y, f\.w, f\.h, \{ tail, \.\.\.\(bb\.tone === 'error' \? \{ edge: G\.CORAL \} : \{\}\) \}\);/, 'errors get the coral edge');
assert.match(agent, /rt\.said = i \? 'Noted\. Tell me what to fix\.' : 'Thanks, noted\.'; rt\.rects = \[\];/, 'either answer is acknowledged and takes no more clicks');
console.log('cursor rating tests: passed');
