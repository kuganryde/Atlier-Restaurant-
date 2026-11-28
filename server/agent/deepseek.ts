import { CircuitBreaker } from '../limits.ts';
import * as store from '../store.ts';
import { providerBudgetOk } from './abuse.ts';

// Supports both DeepSeek API and local sovereign Ollama (OpenAI chat-completions dialect).
// Plain fetch only — zero third-party SDK bloat.

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}
export type Msg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolDef {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export class AiUnavailable extends Error {}

const breaker = new CircuitBreaker(5, 60_000);

const ollamaBase = () => (process.env.OLLAMA_BASE_URL || '').replace(/\/$/, '');
const ollamaModel = () => process.env.OLLAMA_MODEL || 'qwen2.5:3b';

export function activeProvider(): { provider: 'deepseek' | 'ollama' | 'none'; model: string; base: string } {
  const pref = store.getRuntimeConfig().llmProvider;
  const hasDeepseek = !!process.env.DEEPSEEK_API_KEY;
  const hasOllama = !!ollamaBase();

  if (pref === 'ollama' && hasOllama) {
    return { provider: 'ollama', model: ollamaModel(), base: `${ollamaBase()}/v1` };
  }
  if (pref === 'deepseek' && hasDeepseek) {
    return { provider: 'deepseek', model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', base: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '') };
  }
  if (hasDeepseek) {
    return { provider: 'deepseek', model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', base: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '') };
  }
  if (hasOllama) {
    return { provider: 'ollama', model: ollamaModel(), base: `${ollamaBase()}/v1` };
  }
  return { provider: 'none', model: '', base: '' };
}

export const aiEnabled = () => store.getRuntimeConfig().conciergeEnabled && activeProvider().provider !== 'none';

async function callOpenAiCompat(
  base: string,
  apiKey: string,
  model: string,
  messages: Msg[],
  tools: ToolDef[],
  timeoutMs: number,
): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.3, // low: this bot books tables, it should not improvise
    max_tokens: apiKey === 'ollama' ? 240 : 600,
    stream: false,
  };
  if (tools.length) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    console.error(`[ai] provider ${res.status}`);
    if (res.status === 429 || res.status >= 500) breaker.failure();
    throw new AiUnavailable(`status ${res.status}`);
  }
  const body = (await res.json()) as { choices?: { message?: { content: string | null; tool_calls?: ToolCall[] } }[] };
  const message = body.choices?.[0]?.message;
  if (!message) throw new AiUnavailable('empty response');
  breaker.success();
  return message;
}

export async function complete(messages: Msg[], tools: ToolDef[] = []): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const target = activeProvider();
  if (target.provider === 'none') throw new AiUnavailable('no provider');
  if (breaker.isOpen()) throw new AiUnavailable('circuit open');
  if (!providerBudgetOk()) throw new AiUnavailable('daily budget reached');

  const timeoutMs = Number(process.env.DEEPSEEK_TIMEOUT_MS || (target.provider === 'ollama' ? Number(process.env.OLLAMA_TIMEOUT_MS || 90_000) : 20_000));
  const key = target.provider === 'deepseek' ? (process.env.DEEPSEEK_API_KEY || '') : 'ollama';

  try {
    return await callOpenAiCompat(target.base, key, target.model, messages, tools, timeoutMs);
  } catch (err) {
    // Cost-effective sovereign failover: if DeepSeek fails and local Ollama is configured, fail over seamlessly.
    if (target.provider === 'deepseek' && ollamaBase()) {
      try {
        console.warn('[ai] DeepSeek failed, failing over to local Ollama');
        return await callOpenAiCompat(`${ollamaBase()}/v1`, 'ollama', ollamaModel(), messages, tools, Number(process.env.OLLAMA_TIMEOUT_MS || 90_000));
      } catch {
        // fall through to standard error handling
      }
    }
    if (err instanceof AiUnavailable) throw err;
    breaker.failure();
    console.error('[ai] request failed', err instanceof Error ? err.name : 'error');
    throw new AiUnavailable('request failed');
  }
}
