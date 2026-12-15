// Thinking written into the reply as <think>…</think> (#245): it's taken out before the screen and the voice get the
// text, and goes to the thinking display instead, whatever the chunking. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { ThinkFilter, EchoFilter, ReplyStream } = await import('../reply.mjs');
const { SpeechText } = await import('../speech.mjs');

// Turns through one ThinkFilter in chunks of n, each turn ended with flush(): what's shown and what went to thinking.
const filter = (turns, n) => {
  let shown = '', thought = '';
  const f = new ThinkFilter((t) => { thought += t; });
  for (const text of [].concat(turns)) { for (let k = 0; k < text.length; k += n) shown += f.push(text.slice(k, k + n)); shown += f.flush(); }
  return { shown, thought };
};
for (const n of [1, 2, 3, 5, 8, 1000]) {
  const at = `chunk ${n}`;
  // Qwen3 / DeepSeek-R1 style: the block first, then the answer.
  let r = filter('<think>\nThey want the time in Paris. I should check.\n</think>\n\nIt is 3pm in Paris.', n);
  assert.equal(r.shown, 'It is 3pm in Paris.', at);
  assert.equal(r.thought, '\nThey want the time in Paris. I should check.\n', at);
  // The other names, any case, mid-reply too (Gemini 3 leaks <thinking> blocks).
  assert.equal(filter('Sure. <thinking>Plan: open Safari.</thinking> Opening Safari now.', n).shown, 'Sure. Opening Safari now.', at);
  assert.equal(filter('<THOUGHT>hmm</THOUGHT>Done.', n).shown, 'Done.', at);
  // Still open when the turn ends (cut short): dropped, and the next turn is untouched.
  r = filter(['<think>Let me think about this', 'Here you go.'], n);
  assert.equal(r.shown, 'Here you go.', at); assert.equal(r.thought, 'Let me think about this', at);
  // A stray closing tag (the opening one was in the model's template) is dropped.
  assert.equal(filter('The answer is 4.</think>', n).shown, 'The answer is 4.', at);
  // Ordinary text is left alone: other tags, a "<" that isn't a tag, a tag cut short at the very end.
  for (const s of ['Use <b>bold</b> and a < b, <3', 'My <thinkpad> is old.', 'Type <thin', 'x </thought', 'No tags here.\nTwo lines.']) {
    assert.equal(filter(s, n).shown, s, `${at}: ${s}`);
  }
}

// The sidekick's path for a spoken reply (sidekick.mjs): text → ThinkFilter → EchoFilter → ReplyStream → SpeechText,
// over two turns with a tool call between them. The thinking is never said or shown; the answer is both.
for (const n of [1, 4, 1000]) {
  const said = [], thought = []; let shown = '';
  const spoken = new SpeechText((s) => said.push(s));
  const reply = new ReplyStream((ev) => { if (ev.type === 'text') { spoken.push(ev.text); shown += ev.text; } });
  const think = new ThinkFilter((t) => thought.push(t)), echoes = new EchoFilter();
  const echo = { push: (t) => echoes.push(think.push(t)), flush: () => echoes.push(think.flush()) + echoes.flush() };
  const turns = [
    '<think>\nThey asked about the weather. I need to call the weather tool first.\n</think>\n\nOn it, checking Paris.',
    "<thinking>The tool says 18 degrees and sunny. Keep it short.</thinking>\nIt's 18 degrees and sunny in Paris.",
  ];
  for (const text of turns) {
    for (let k = 0; k < text.length; k += n) reply.push(echo.push(text.slice(k, k + n)));
    reply.push(echo.flush()); reply.endTurn(); spoken.flush();
  }
  reply.finish(); spoken.flush();
  const heard = said.join(' ');
  assert.match(heard, /On it, checking Paris\./, `chunk ${n}: ${heard}`);
  assert.match(heard, /18 degrees and sunny in Paris\./, `chunk ${n}: ${heard}`);
  assert.doesNotMatch(heard, /weather tool|tool says|Keep it short|think/i, `chunk ${n}: thinking was spoken: ${heard}`);
  assert.equal(shown, "On it, checking Paris. It's 18 degrees and sunny in Paris.", `chunk ${n}`);
  assert.match(thought.join(''), /I need to call the weather tool first\.[\s\S]*Keep it short\./, `chunk ${n}`);
}

// sidekick.mjs puts the model's text through the ThinkFilter first, at every chunk and at every flush.
{
  const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
  assert.match(side, /const think = new ThinkFilter\(\(t\) => ui\(\{ kind: 'agent', e: \{ type: 'thinking', text: t \} \}\)\);/);
  assert.match(side, /const echo = \{ push: \(t\) => echoes\.push\(think\.push\(t\)\), flush: \(\) => echoes\.push\(think\.flush\(\)\) \+ echoes\.flush\(\) \};/);
  assert.match(side, /if \(e\.type === 'text_delta'\) \{\s*const t = echo\.push\(e\.text\);/);
}
console.log('think tests: all passed');
