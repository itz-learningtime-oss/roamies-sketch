// web_search answers from the fast keyless engines, and only falls back to the slow side search when they're empty or slow.
import assert from 'node:assert/strict';
import { fastWebSearch } from '../tools.mjs';

const HITS = (who) => `Web search results for: "q"\n\n1. [A page](https://example.com) from ${who}\n`;
const NONE = 'No search results found for: "q". All search engines were unavailable or returned no results.';
const fake = (name, ms, result, log) => ({
  name: 'web_search', description: name, parameters: {},
  execute: (args, ctx) => new Promise((resolve, reject) => {
    log.push(`${name} start`);
    const t = setTimeout(() => { log.push(`${name} done`); result instanceof Error ? reject(result) : resolve(result); }, ms);
    ctx.signal.addEventListener('abort', () => { clearTimeout(t); log.push(`${name} stopped`); reject(new Error('aborted')); }, { once: true });
  }),
});
const run = (engines, side, hedge = 50) => fastWebSearch(engines, side, hedge).execute({ query: 'q' }, { signal: new AbortController().signal });

{
  const log = [];
  assert.equal(await run(fake('engines', 5, HITS('engines'), log), fake('side', 5, HITS('side'), log)), HITS('engines'), 'quick engine results are used');
  assert.ok(!log.includes('side start'), 'the side search never starts when the engines answer in time');
}
{
  const log = [];
  assert.equal(await run(fake('engines', 5, NONE, log), fake('side', 5, HITS('side'), log)), HITS('side'), 'empty engines fall back to the side search');
}
{
  const log = [];
  assert.equal(await run(fake('engines', 5, new Error('offline'), log), fake('side', 5, HITS('side'), log)), HITS('side'), 'failing engines fall back to the side search');
}
{
  const log = [];
  assert.equal(await run(fake('engines', 300, HITS('engines'), log), fake('side', 20, HITS('side'), log)), HITS('side'), 'slow engines: the side search starts as a backup and the first with results wins');
  assert.ok(log.includes('engines stopped'), 'the slower search is stopped');
}
{
  const log = [];
  assert.equal(await run(fake('engines', 100, HITS('engines'), log), fake('side', 2000, HITS('side'), log)), HITS('engines'), 'slow engines still win if they beat the backup');
  assert.ok(log.includes('side stopped'), 'the side search is stopped once the engines answer');
}
{
  const log = [];
  assert.equal(await run(fake('engines', 5, NONE, log), fake('side', 5, 'No search results: every search engine host is blocked', log)), NONE, "nothing either way: the engines' message");
}
{
  const log = [], ctl = new AbortController();
  const p = fastWebSearch(fake('engines', 500, HITS('engines'), log), fake('side', 500, HITS('side'), log), 20).execute({ query: 'q' }, { signal: ctl.signal });
  setTimeout(() => ctl.abort(), 60);
  await assert.rejects(p, 'stopping the request stops the search');
  assert.ok(log.includes('engines stopped') && log.includes('side stopped'), 'both searches are stopped');
}
console.log('websearch tests passed');
