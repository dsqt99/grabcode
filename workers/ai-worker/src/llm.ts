// One JSON-schema-constrained call to the self-hosted OpenAI-compatible endpoint (vLLM, Qwen). No external LLM API.
// Shared by every ai-worker task; a task brings its own prompt, schema and cleaning.
import type { AiCallUsage, AiTask } from '@grabcode/contracts/schemas';

export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
}

export class NonRetryable extends Error {}
export const isRetryable = (err: unknown) => !(err instanceof NonRetryable);

const DEFAULT_BASE_URL = 'https://vllm.anm05.com/v1';
const DEFAULT_MODEL = 'qwen-3.6-35b-a3b';

/** Empty env value = default, like brief-worker. `configured` false: nothing is sent anywhere. */
export function llmEnv(env: Record<string, string | undefined>) {
  const apiKey = env.LLM_API_KEY || '';
  return {
    baseUrl: (env.LLM_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ''),
    model: env.LLM_MODEL || DEFAULT_MODEL,
    apiKey,
    configured: !!(env.LLM_BASE_URL || apiKey),
  };
}

const count = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null);

/** The model's JSON text and what the call cost. Tokens are null when the endpoint sent none (never guessed). */
export async function chatJson(
  cfg: LlmConfig,
  task: AiTask,
  system: string,
  user: string,
  jsonSchema: { name: string; schema: object },
  maxTokens = 1500,
): Promise<{ content: string; usage: AiCallUsage }> {
  const started = Date.now();
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    signal: AbortSignal.timeout(cfg.timeoutMs),
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: maxTokens,
      temperature: 0.2,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_schema', json_schema: jsonSchema },
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
  if (!res.ok) {
    const msg = `LLM ${res.status}: ${(await res.text()).slice(0, 500)}`;
    throw res.status === 429 || res.status >= 500 ? new Error(msg) : new NonRetryable(msg);
  }
  const json = (await res.json()) as { model?: string; usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } | null; choices?: { message?: { content?: string | null } }[] };
  const content = json.choices?.[0]?.message?.content ?? '';
  if (!content) throw new Error('LLM returned empty content');
  return {
    content,
    usage: { task, model: json.model ?? cfg.model, promptTokens: count(json.usage?.prompt_tokens), completionTokens: count(json.usage?.completion_tokens), latencyMs: Date.now() - started },
  };
}

/** Customer, coder or chat text cannot close the data region early: the marker tags are removed. */
export const fence = (t: string, tag: string) => t.replace(new RegExp(`<\\/?\\s*${tag}\\s*>`, 'gi'), '');
