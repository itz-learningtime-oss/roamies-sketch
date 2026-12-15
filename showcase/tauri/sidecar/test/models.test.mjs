import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { stream } from '@kenkaiiii/gg-ai';
import { getModelsForProvider, getSupportedThinkingLevels, setProviderCatalog } from '@kenkaiiii/gg-core';
import { updateModelPicks } from '../models.mjs';
import { seesImages } from '../providers.mjs';
import { findModelByName, findModelMention } from '../route.mjs';

const picks = {
  provider: 'openai', model: 'gpt-6.2-astra', lastModels: { openai: 'gpt-6.2-astra', gemini: 'gemini-4-argon' },
  heavy: { web: 'openai:gpt-6.2-astra-fast', draw: 'gemini:gemini-3-flash' },
  crew: { scout: 'openrouter:qwen/qwen3.8-max', builder: 'local:gemini-4-argon' },
  fallbacks: ['gemini:gemini-4-argon', 'openai:gpt-6-luna'],
};
updateModelPicks(picks);
updateModelPicks(picks);
assert.equal(picks.model, 'gpt-6.3-astra');
assert.deepEqual(picks.lastModels, { openai: picks.model, gemini: 'gemini-4-neon' });
assert.deepEqual(picks.heavy, { web: 'openai:gpt-6.3-astra-fast', draw: 'gemini:gemini-3.6-flash' });
assert.deepEqual(picks.crew, { scout: 'openrouter:qwen/qwen3.8-max-0902', builder: 'local:gemini-4-argon' });
assert.deepEqual(picks.fallbacks, ['gemini:gemini-4-neon', 'openai:gpt-6-luna']);
const router = getModelsForProvider('openrouter')[0];
setProviderCatalog('openrouter', [router, { ...router, id: 'qwen/qwen3.8-max' }]);
const custom = { provider: 'openrouter', model: 'qwen/qwen3.8-max' };
updateModelPicks(custom);
assert.equal(custom.model, 'qwen/qwen3.8-max', 'keep a still-listed id on a custom endpoint');

const candidates = ['openai', 'gemini'].flatMap(getModelsForProvider);
assert.equal(findModelMention('use GPT-6.3 Astra Fast', candidates).spec, picks.heavy.web);
assert.equal(findModelMention('use GPT-6.3 Astra faster', candidates).model, picks.model);
assert.equal(findModelMention('GPT-6 Luna failed; use GPT-6.3 Astra', candidates).model, picks.model);
assert.equal(findModelMention('use GPT-6.3 Astra Fast, please', candidates).spec, picks.heavy.web);
assert.equal(findModelByName('Astra', candidates).model, picks.model);
assert.equal(findModelByName('Neon', candidates).model, picks.lastModels.gemini);
assert.ok(seesImages('gemini', 'gemini-4-neon'));
assert.ok(!seesImages('openai', 'gpt-6.2-astra'));

// Exercise GG's Responses transport without a real account.
let body;
const server = createServer(async (req, res) => {
  let data = '';
  for await (const chunk of req) data += chunk;
  body = JSON.parse(data);
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  res.end('data: {"type":"response.completed","response":{"status":"completed","output":[]}}\n\n');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  for (const model of ['gpt-6.3-astra', 'gpt-6.3-astra-fast', 'gpt-6.2-sol-fast']) {
    assert.ok(seesImages('openai', model));
    assert.ok(getSupportedThinkingLevels('openai', model).includes('ultra'));
    const result = stream({ provider: 'openai', model, accountId: 'test', apiKey: 'test', thinking: 'ultra',
      baseUrl: `http://127.0.0.1:${server.address().port}`, messages: [{ role: 'user', content: 'hi' }] });
    for await (const event of result) if (event.type === 'error') throw event.error;
    await result.response;
    assert.equal(body.model, model.replace(/-fast$/, ''));
    assert.equal(body.service_tier, model.endsWith('-fast') ? 'priority' : undefined);
    assert.equal(body.reasoning.effort, 'xhigh');
  }
} finally { server.close(); }
console.log('model upgrades ok');
