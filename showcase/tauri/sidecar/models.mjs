import { providerRegistry } from '@kenkaiiii/gg-ai';
import { getModelsForProvider, setProviderCatalog } from '@kenkaiiii/gg-core';

// GG 7 has the same Astra limits and billing as 6.3, but knows only the 6.2 ids. Remove this bridge with GG 8.
const astra = 'gpt-6.3-astra';
const openai = getModelsForProvider('openai');
if (!openai.some(m => m.id === astra) && openai.some(m => m.id === 'gpt-6.2-astra')) {
  setProviderCatalog('openai', openai.map(m => m.id.startsWith('gpt-6.2-astra')
    ? { ...m, id: m.id.replace('6.2', '6.3'), name: m.name.replace('6.2', '6.3') } : m));
  const api = providerRegistry.get('openai');
  providerRegistry.register('openai', {
    ...api,
    stream(options) {
      const fast = options.model === `${astra}-fast`;
      if (!fast && options.model !== astra) return api.stream(options);
      // Fast is a priority request, not a model id; Ultra is a client preset, not a wire effort.
      return api.stream({ ...options, model: astra, ...(fast ? { speed: 'fast' } : {}),
        thinking: options.thinking === 'ultra' ? 'xhigh' : options.thinking });
    },
  });
}

const replacements = new Map([
  ['openai:gpt-6.2-astra', astra], ['openai:gpt-6.2-astra-fast', `${astra}-fast`],
  ['gemini:gemini-4-argon', 'gemini-4-neon'], ['gemini:gemini-3-flash', 'gemini-3.6-flash'],
  ['openrouter:qwen/qwen3.8-max', 'qwen/qwen3.8-max-0902'],
]);

// Only replace a retired choice if its successor is listed on the same endpoint.
export function updateModelPicks(config) {
  const replace = (provider, id) => {
    const next = replacements.get(`${provider}:${id}`);
    if (!next) return id;
    const available = getModelsForProvider(provider).map(m => m.id);
    return !available.includes(id) && available.includes(next) ? next : id;
  };
  const replaceSpec = spec => {
    if (!replacements.has(spec)) return spec;
    const [provider, id] = spec.split(':');
    return `${provider}:${replace(provider, id)}`;
  };
  config.model = replace(config.provider, config.model);
  for (const [provider, id] of Object.entries(config.lastModels ?? {})) config.lastModels[provider] = replace(provider, id);
  for (const slots of [config.heavy, config.crew, config.fallbacks]) {
    if (slots && typeof slots === 'object') for (const [key, spec] of Object.entries(slots)) slots[key] = replaceSpec(spec);
  }
}
