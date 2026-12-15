import { isUserRequest } from '../store.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolveToolSchema } from '@kenkaiiii/gg-ai';
import { z } from 'zod';
import { createTools } from '../tools.mjs';
import { createAgents, holdAfterLaunch } from '../agents.mjs';
import { createMcpTools } from '../mcp.mjs';
import { leanTools } from '../lean.mjs';
import { LITE_TOOLS, liteSystem } from '../lite.mjs';
import { EMOTES } from '../reply.mjs';
import { VOICE_CUES } from '../speech.mjs';
import { hasHands, platformLine } from '../platform.mjs';

// Evaluate the production templates and registration, not a parallel copy of the instructions.
const source = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `missing sidekick section: ${from}`);
  return source.slice(start, end);
}
const noop = () => {}, blank = () => '', userName = 'Alex', HANDS_OK = hasHands(process.platform, process.env.ROAMIES_HANDS);
const { tools } = createTools({ userName, workdir: '/Users/alex/Roamies', allowActions: () => false, ui: noop, ask: noop, openUrl: noop,
  focus: HANDS_OK ? {} : null, jobs: {}, skills: {}, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: blank });
const agents = createAgents({ root: '/fixture/Roamies', userName, config: {}, ui: noop });
const MAC = process.platform === 'darwin', LINUX = process.platform === 'linux';
runInNewContext(section('// The app\'s own manual', '// Background agents (agents.mjs)') + section('tools.push(...agents.tools)', '// Connections (mcp.mjs)') +
  section('tools.push(...createMcpTools', '// The step trail:'), { tools, z, agents, createMcpTools, mcp: {}, ask: noop, isYes: noop, userName, checkMcpCall: noop,
  process: { platform: process.platform }, MAC, LINUX, HANDS_OK, holdAfterLaunch, leanTools });
export { tools };

const templates = [section('const LOOKS =', 'const VOICE_OK ='), section('const VOICE_ON =', '// Made once per request.'),
  section('const litePrompt =', 'const TZ ='), `({system, withLive, selected: ${section('tools: config.lite ?', ',\n    maxTurns:').slice(7)}})`].join('\n');
export function fixture(mode, local = false) {
  const config = { look: 'classic', lite: mode.startsWith('lite'), replies: mode.endsWith('voice') ? 'voice' : 'text' };
  const { system, selected, withLive } = runInNewContext(templates, {
    config, isUserRequest, tools, LITE_TOOLS, liteSystem, userName, EMOTES, VOICE_CUES, HANDS_OK, VOICE_OK: true, speech: { on: true }, tts: () => ({ local }),
    DEFAULT_VOICE: '', VERSION: '1.0.0', PANEL: 'the panel (click my menu bar icon)', PLATFORM: platformLine(process.platform, { macVersion: '15.5', arch: 'arm64' }),
    TZ: 'America/New_York', tzOffset: () => 'UTC-04:00', createHash, logLine: noop, livePrompt: (text) => ({ turn: `Front: ${text}`, setup: 'Voice: off', memory: 'No open commitments.' }),
  });
  const definitions = () => selected.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: resolveToolSchema(t) }));
  const prefix = () => system() + '\n' + JSON.stringify(definitions());
  const first = { role: 'user', content: '[09:00] Hi' }, second = { role: 'user', content: '[09:01] Thanks' };
  const cold = prefix(), history = withLive([first]);
  const repeat = withLive([...history, { role: 'assistant', content: 'Hello' }, second]);
  const repeated = prefix();
  assert.equal(repeated, cold);
  assert.equal(repeat[0].content, history[0].content);
  assert.match(history[0].content, /Memory #/);
  assert.match(repeat[2].content, /Front: .*Thanks/);
  assert.doesNotMatch(repeat[2].content, /Memory #/);
  return { system: system(), definitions: definitions(), cold, repeated };
}

export const modes = ['text', 'voice', 'lite-text', 'lite-voice'];
