import { CircuitBreaker } from '../limits.ts';
import { providerBudgetOk } from './abuse.ts';
import { mayRun } from '../admin.ts';

// DeepSeek speaks the OpenAI chat-completions dialect, so plain fetch is enough (no SDK to audit).
// https://api-docs.deepseek.com/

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
export const aiEnabled = () => !!process.env.DEEPSEEK_API_KEY;

/** Running total of one chat's provider usage, so each conversation can be costed and logged. */
export interface Meter { calls: number; tokensIn: number; tokensOut: number }
export const newMeter = (): Meter => ({ calls: 0, tokensIn: 0, tokensOut: 0 });

/** Estimated USD for a meter. Prices (per million tokens) are set by AI_PRICE_IN_PER_MTOK / AI_PRICE_OUT_PER_MTOK: check your provider's current rates. */
export const estimateCostUsd = (m: Meter) =>
  (m.tokensIn * Number(process.env.AI_PRICE_IN_PER_MTOK || 0.28) + m.tokensOut * Number(process.env.AI_PRICE_OUT_PER_MTOK || 1.1)) / 1_000_000;

export async function complete(messages: Msg[], tools: ToolDef[], meter?: Meter): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new AiUnavailable('no key');
  // Fail fast while the provider is struggling instead of stacking up slow requests.
  if (breaker.isOpen()) throw new AiUnavailable('circuit open');
  // Hard daily ceiling on provider requests: the chat degrades to the booking form instead of running up a bill.
  if (!providerBudgetOk()) throw new AiUnavailable('daily budget reached');
  // The owner can switch the concierge off or cap its monthly spend from the dashboard.
  if (!mayRun('concierge')) throw new AiUnavailable('switched off or monthly cap reached');
  const base = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
        messages,
        tools,
        tool_choice: 'auto',
        temperature: 0.3, // low: this bot books tables, it should not improvise
        max_tokens: 600,
        stream: false,
      }),
      signal: AbortSignal.timeout(Number(process.env.DEEPSEEK_TIMEOUT_MS || 20_000)),
    });
    if (!res.ok) {
      // Log status only: provider error bodies can echo prompt content.
      console.error(`[ai] DeepSeek ${res.status}`);
      if (res.status === 429 || res.status >= 500) breaker.failure();
      throw new AiUnavailable(`status ${res.status}`);
    }
    const body = (await res.json()) as { choices?: { message?: { content: string | null; tool_calls?: ToolCall[] } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const message = body.choices?.[0]?.message;
    if (!message) throw new AiUnavailable('empty response');
    breaker.success();
    if (meter) {
      meter.calls++;
      meter.tokensIn += body.usage?.prompt_tokens ?? 0;
      meter.tokensOut += body.usage?.completion_tokens ?? 0;
    }
    return message;
  } catch (err) {
    if (err instanceof AiUnavailable) throw err;
    breaker.failure();
    console.error('[ai] request failed', err instanceof Error ? err.name : 'error');
    throw new AiUnavailable('request failed');
  }
}
