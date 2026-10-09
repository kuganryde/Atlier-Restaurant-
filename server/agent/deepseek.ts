import { CircuitBreaker } from '../limits.ts';
import { providerBudgetOk } from './abuse.ts';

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

export async function complete(messages: Msg[], tools: ToolDef[]): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new AiUnavailable('no key');
  // Fail fast while the provider is struggling instead of stacking up slow requests.
  if (breaker.isOpen()) throw new AiUnavailable('circuit open');
  // Hard daily ceiling on provider requests: the chat degrades to the booking form instead of running up a bill.
  if (!providerBudgetOk()) throw new AiUnavailable('daily budget reached');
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
    const body = (await res.json()) as { choices?: { message?: { content: string | null; tool_calls?: ToolCall[] } }[] };
    const message = body.choices?.[0]?.message;
    if (!message) throw new AiUnavailable('empty response');
    breaker.success();
    return message;
  } catch (err) {
    if (err instanceof AiUnavailable) throw err;
    breaker.failure();
    console.error('[ai] request failed', err instanceof Error ? err.name : 'error');
    throw new AiUnavailable('request failed');
  }
}
