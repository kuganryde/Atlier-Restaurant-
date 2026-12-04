import { CircuitBreaker } from '../limits.ts';
import { providerBudgetOk } from './abuse.ts';
import { mayRun } from '../admin.ts';

// Chat-completions client for DeepSeek's hosted API and, optionally, a self-hosted Ollama
// (both speak the OpenAI chat-completions dialect). Plain fetch only: no SDK in the supply chain.
//
// Provider choice is deployment config (env), not a dashboard toggle: AI_PROVIDER=deepseek|ollama|auto.
// On/off and the monthly spend cap stay on the dashboard via admin.mayRun('concierge').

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

type Provider = 'deepseek' | 'ollama';
interface Target {
  provider: Provider;
  model: string;
  base: string;
}

// One breaker per provider, so a DeepSeek outage does not also block the Ollama fallback.
const breakers: Record<Provider, CircuitBreaker> = { deepseek: new CircuitBreaker(5, 60_000), ollama: new CircuitBreaker(5, 60_000) };

const deepseekTarget = (): Target | null =>
  process.env.DEEPSEEK_API_KEY
    ? { provider: 'deepseek', model: process.env.DEEPSEEK_MODEL || 'deepseek-chat', base: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '') }
    : null;
const ollamaTarget = (): Target | null => {
  const base = (process.env.OLLAMA_BASE_URL || '').replace(/\/$/, '');
  return base ? { provider: 'ollama', model: process.env.OLLAMA_MODEL || 'qwen2.5:3b', base: `${base}/v1` } : null;
};

/** The provider the next request goes to first: AI_PROVIDER if that one is configured, else DeepSeek, else Ollama. */
export function activeProvider(): { provider: Provider | 'none'; model: string } {
  const t = primary();
  return t ? { provider: t.provider, model: t.model } : { provider: 'none', model: '' };
}
function primary(): Target | null {
  const pref = (process.env.AI_PROVIDER || 'auto').toLowerCase();
  if (pref === 'ollama') return ollamaTarget() ?? deepseekTarget();
  return deepseekTarget() ?? ollamaTarget();
}
/** Only fail over from the hosted API to a local model, never the other way (that would leak chats to a third party unasked). */
const fallback = (t: Target): Target | null => (t.provider === 'deepseek' ? ollamaTarget() : null);

export const aiEnabled = () => primary() !== null;

/** Running total of one chat's provider usage, so each conversation can be costed and logged. */
export interface Meter { calls: number; tokensIn: number; tokensOut: number }
export const newMeter = (): Meter => ({ calls: 0, tokensIn: 0, tokensOut: 0 });

/** Estimated USD for a meter. Prices (per million tokens) are set by AI_PRICE_IN_PER_MTOK / AI_PRICE_OUT_PER_MTOK: check your provider's current rates. */
export const estimateCostUsd = (m: Meter) =>
  (m.tokensIn * Number(process.env.AI_PRICE_IN_PER_MTOK || 0.28) + m.tokensOut * Number(process.env.AI_PRICE_OUT_PER_MTOK || 1.1)) / 1_000_000;

type Reply = { content: string | null; tool_calls?: ToolCall[] };

async function call(t: Target, messages: Msg[], tools: ToolDef[], meter?: Meter): Promise<Reply> {
  const breaker = breakers[t.provider];
  // Fail fast while the provider is struggling instead of stacking up slow requests.
  if (breaker.isOpen()) throw new AiUnavailable('circuit open');
  const local = t.provider === 'ollama';
  const payload: Record<string, unknown> = {
    model: t.model,
    messages,
    temperature: 0.3, // low: this bot books tables, it should not improvise
    max_tokens: local ? 240 : 600, // small local models ramble and are slow; keep replies short
    stream: false,
  };
  if (tools.length) {
    payload.tools = tools;
    payload.tool_choice = 'auto';
  }
  const timeoutMs = local ? Number(process.env.OLLAMA_TIMEOUT_MS || 90_000) : Number(process.env.DEEPSEEK_TIMEOUT_MS || 20_000);
  try {
    const res = await fetch(`${t.base}/chat/completions`, {
      method: 'POST',
      // Ollama ignores the key; send a placeholder rather than the DeepSeek key, which must never leave for another host.
      headers: { Authorization: `Bearer ${local ? 'ollama' : process.env.DEEPSEEK_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      // Log status only: provider error bodies can echo prompt content.
      console.error(`[ai] ${t.provider} ${res.status}`);
      if (res.status === 429 || res.status >= 500) breaker.failure();
      throw new AiUnavailable(`status ${res.status}`);
    }
    const body = (await res.json()) as { choices?: { message?: Reply }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const message = body.choices?.[0]?.message;
    if (!message) throw new AiUnavailable('empty response');
    breaker.success();
    if (meter) {
      meter.calls++;
      // Only hosted tokens cost money; local calls are counted but not priced.
      if (!local) {
        meter.tokensIn += body.usage?.prompt_tokens ?? 0;
        meter.tokensOut += body.usage?.completion_tokens ?? 0;
      }
    }
    return message;
  } catch (err) {
    if (err instanceof AiUnavailable) throw err;
    breaker.failure();
    console.error(`[ai] ${t.provider} request failed`, err instanceof Error ? err.name : 'error');
    throw new AiUnavailable('request failed');
  }
}

export async function complete(messages: Msg[], tools: ToolDef[] = [], meter?: Meter): Promise<Reply> {
  const t = primary();
  if (!t) throw new AiUnavailable('no provider');
  // Hard daily ceiling on provider requests: the chat degrades to the booking form instead of running up a bill.
  if (!providerBudgetOk()) throw new AiUnavailable('daily budget reached');
  // The owner can switch the concierge off or cap its monthly spend from the dashboard.
  if (!mayRun('concierge')) throw new AiUnavailable('switched off or monthly cap reached');
  try {
    return await call(t, messages, tools, meter);
  } catch (err) {
    const fb = fallback(t);
    if (!fb) throw err;
    console.warn(`[ai] ${t.provider} unavailable, falling back to ${fb.provider}`);
    return call(fb, messages, tools, meter);
  }
}
