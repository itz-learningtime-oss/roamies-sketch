import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { providerRegistry, resolveToolSchema, StreamResult } from '@kenkaiiii/gg-ai';
import { ApiChat, chatHistory, LOAD_TOOLS, CHAT_TOOLS } from '../chat.mjs';
import { agentEvents } from '../agentstream.mjs';
import { fitContext, forDisk, forProvider } from '../store.mjs';
import { LITE_TOOLS } from '../lite.mjs';
import { tools } from './prefix-fixture.mjs';
import { conversation } from './efficiency.mjs';

const source = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
const make = source.slice(source.indexOf('function makeAgent(cc)'), source.indexOf('let credsBaseUrl;'));
const text = text => ({ type: 'text', text });
const call = (name, id, args) => ({ type: 'tool_call', name, id, args });
const user = content => ({ role: 'user', content });
const assistant = (...content) => ({ role: 'assistant', content });
const result = (toolCallId, content) => ({ role: 'tool', content: [{ type: 'tool_result', toolCallId, content }] });
const report = 'start ' + 'a completed sample '.repeat(1200) + ' end';
const previous = [user('Check the old sample'), assistant(call('read_file', 'first', { path: 'sample' })),
  result('first', report), assistant(text('Approved.'))];
const original = structuredClone(previous);
const all = tools.map(t => ({ ...t, execute: async () => { throw Error('Unexpected tool'); } }));
const jobs = all.find(t => t.name === 'list_jobs');
let ran = 0;
jobs.execute = async () => { ran++; return report; };
function create(provider, lite = false, budget = 120000) {
  const live = conversation(() => 'Current commitments');
  const agent = runInNewContext(`let agent,controller,agentRoute,credsBaseUrl; ${make}; makeAgent(null); agent`, {
    ApiChat, chatHistory, LITE_TOOLS, LITE_TURNS: 6, fitContext, forProvider, AbortController, tools: all,
    config: { model: 'fixture', provider, lite }, session: { id: 'fixture', messages: previous },
    system: () => 'Test', getModel: () => ({}), routed: null, thinkingFor: () => undefined,
    requestBudget: () => budget, withLive: live.withLive, lastFactIds: [], touchFacts() {},
    credsFor: async () => ({ accessToken: 'fixture' }),
  });
  return { agent, live };
}
async function ask(agent, words) {
  for await (const e of agentEvents(agent.prompt(words))) if (e.type === 'error') throw e.error;
}

// Use the real provider loop and tool validation, replacing only the network response.
for (const provider of ['openai', 'gemini', 'deepseek', 'local', 'anthropic']) {
  const originalProvider = providerRegistry.get(provider);
  const requests = [];
  const replies = [
    assistant(call(LOAD_TOOLS, 'lookup', { names: ['list_jobs', 'list_jobs', 'draw'] })),
    assistant(call('list_jobs', 'jobs', {})), assistant(text('One job.')), assistant(text('Approved.')),
    assistant(text('Lite.')), assistant(text('Short.')),
    assistant(call('list_jobs', 'again', {})), assistant(text('Part one.')), assistant(text('Part two.')),
  ];
  providerRegistry.register(provider, { stream(options) {
    requests.push({ tools: [...options.tools], messages: structuredClone(options.messages) });
    return new StreamResult((async function* () {
      const message = replies.shift();
      for (const p of message.content) yield p.type === 'tool_call' ? { ...p, type: 'toolcall_done' } : { type: 'text_delta', text: p.text };
      const stopReason = message.content[0].text === 'Part one.' ? 'max_tokens' : message.content.some(p => p.type === 'tool_call') ? 'tool_use' : 'end_turn';
      yield { type: 'done', stopReason };
      return { message, stopReason, usage: { inputTokens: 50, outputTokens: 5 } };
    })());
  } });
  try {
    ran = 0;
    const { agent, live } = create(provider);
    const other = create(provider).agent;
    await ask(agent, 'List jobs');
    assert.equal(ran, 1);
    const first = requests[0], names = first.tools.map(t => t.name);
    assert.deepEqual(names, [...all.filter(t => CHAT_TOOLS.has(t.name)).map(t => t.name), LOAD_TOOLS]);
    const lookup = first.tools.at(-1);
    const extra = resolveToolSchema(lookup).properties.names.items.enum;
    assert.deepEqual(extra, all.filter(t => !CHAT_TOOLS.has(t.name)).map(t => t.name));
    assert.equal(lookup.parameters.safeParse({ names: ['unregistered'] }).success, false);
    assert.equal(lookup.parameters.safeParse({ names: [] }).success, false);
    assert.equal(requests[1].tools.filter(t => t === jobs).length, 1);
    assert.equal(requests[1].tools.find(t => t.name === 'draw'), all.find(t => t.name === 'draw'));
    assert.ok(!other.options.tools.includes(jobs));
    assert.match(JSON.stringify(first.messages), /start .*\[excerpt\].* end/);
    assert.equal(requests[2].messages.at(-1).content[0].content, report);
    const saved = forDisk(agent.getMessages());
    assert.deepEqual(saved.slice(0, previous.length), original);
    assert.equal(saved.at(-2).content[0].content, report);
    assert.doesNotMatch(JSON.stringify(saved), /load_tools|<live-state>|\[excerpt\]/);
    live.front('Front: Calendar');
    await ask(agent, 'Which sample?');
    const next = requests[3];
    assert.deepEqual(next.tools, first.tools);
    assert.doesNotMatch(JSON.stringify(next.messages), /Front: Notes|load_tools/);
    assert.match(next.messages.at(-1).content, /Front: Calendar[^]*Current commitments/);
    assert.deepEqual(forDisk(agent.getMessages()).slice(0, saved.length), saved);
    await ask(create(provider, true).agent, 'Lite?');
    assert.deepEqual(requests[4].tools, all.filter(t => LITE_TOOLS.has(t.name)));
    const tiny = create(provider, false, 12).agent;
    await ask(tiny, 'Short?');
    assert.equal(requests[5].messages.length, 2);
    assert.deepEqual(forDisk(tiny.getMessages()).slice(0, previous.length), original);
    replies.unshift(assistant(call(LOAD_TOOLS, 'reload', { names: ['list_jobs'] })));
    await ask(tiny, 'Continue across the limit');
    const continued = forDisk(tiny.getMessages()).slice(-6);
    assert.equal(continued[0].content, 'Continue across the limit');
    assert.equal(continued[2].content[0].content, report);
    assert.equal(continued[3].content[0].text, 'Part one.');
    assert.equal(continued[4].provenance.kind, 'continuation');
    assert.equal(continued[5].content[0].text, 'Part two.');
    assert.doesNotMatch(JSON.stringify(continued), /load_tools|<live-state>|\[excerpt\]/);
    assert.equal(replies.length, 0);
  } finally { providerRegistry.register(provider, originalProvider); }
}
assert.deepEqual(previous, original);
for (const n of [1, 2, 3, 4, 6, 10, 30, 60]) {
  const past = Array.from({ length: n }, (_, i) => [user('Sample ' + i), assistant(call('read_file', String(i), { path: 'a' })),
    result(String(i), 'a'.repeat(3900)), assistant(text('Approved ' + i))]).flat();
  const active = [user('Next'), assistant(call('read_file', 'active', { path: 'new' })), result('active', report)];
  const msgs = [...past, ...active], projected = chatHistory(msgs);
  assert.deepEqual(projected.slice(-active.length), active);
  const visible = arr => arr.filter(m => m.role !== 'tool');
  assert.deepEqual(visible(projected), visible(msgs));
  if (n <= 4) assert.deepEqual(projected, msgs);
  else assert.match(projected[2].content[0].content, /\[excerpt\]/);
}
console.log('chat ok');
