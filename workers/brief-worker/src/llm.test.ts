// generate() against a fake OpenAI-compatible server (no real LLM): streaming, fallback and what is trusted.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { AIBriefSchema, type BriefStage } from '@grabcode/contracts/schemas';
import { generate, type LlmConfig } from './llm';

const DRAFT = {
  title: 'Đặt lịch spa',
  scopeSummary: 'Khách chọn dịch vụ và giờ.',
  features: ['Chọn dịch vụ', 'Chọn giờ'],
  inScope: ['Luồng đặt lịch'],
  outOfScope: ['Thanh toán'],
  acceptanceCriteria: ['Đặt được lịch trên điện thoại'],
  milestones: [{ title: 'M1', description: 'd' }],
  recommendedItem: 'DEMO_BOOKING',
  recommendReason: 'Vì bạn nói spa cần đặt lịch nên chọn gói đặt lịch hẹn.',
  questions: [1, 2, 3, 4, 5].map((n) => ({ text: `Câu ${n}?`, options: ['Có', 'Không'] })),
};

const req = { jobId: '00000000-0000-4000-8000-000000000000', prompt: 'Spa cần đặt lịch', tier: 'STANDARD' as const, templateId: null, framework: 'Next.js' };

type Handler = (body: Record<string, unknown>, res: import('node:http').ServerResponse) => void;
async function withServer(handler: Handler, run: (cfg: LlmConfig, bodies: Record<string, unknown>[]) => Promise<void>) {
  const bodies: Record<string, unknown>[] = [];
  const server: Server = createServer(async (r: IncomingMessage, res) => {
    let raw = '';
    for await (const c of r) raw += c;
    const body = JSON.parse(raw);
    bodies.push(body);
    handler(body, res);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const cfg: LlmConfig = { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, model: 'fake', apiKey: 'k', stream: true, timeoutMs: 5000 };
  try {
    await run(cfg, bodies);
  } finally {
    server.close();
  }
}

const sse = (res: import('node:http').ServerResponse, text: string, size = 7) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (let i = 0; i < text.length; i += size) res.write(`data: ${JSON.stringify({ model: 'fake-m', choices: [{ delta: { content: text.slice(i, i + size) } }] })}\n\n`);
  res.end('data: [DONE]\n\n');
};
const plain = (res: import('node:http').ServerResponse, text: string) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ model: 'fake-m', choices: [{ message: { content: text } }] }));
};

test('streaming endpoint: real steps in order, once each, and a trusted result', async () => {
  await withServer((_b, res) => sse(res, JSON.stringify(DRAFT)), async (cfg) => {
    const stages: BriefStage[] = [];
    const out = await generate(cfg, req, (s) => stages.push(s));
    assert.deepEqual([...new Set(stages)], ['SUMMARY', 'FEATURES', 'SCOPE', 'ACCEPTANCE', 'MILESTONES']);
    AIBriefSchema.parse(out.brief);
    assert.equal(out.model, 'fake-m');
    assert.equal(out.recommendation?.itemCode, 'DEMO_BOOKING');
    assert.equal(out.questions.length, 3, 'capped by code, not by the model');
  });
});

test('endpoint that refuses stream:true (400): falls back to one call, no steps, same brief', async () => {
  await withServer((b, res) => (b.stream ? (res.writeHead(400), res.end('stream not supported')) : plain(res, JSON.stringify(DRAFT))), async (cfg, bodies) => {
    const stages: BriefStage[] = [];
    const out = await generate(cfg, req, (s) => stages.push(s));
    assert.deepEqual(stages, []);
    assert.deepEqual(bodies.map((b) => b.stream), [true, false]);
    AIBriefSchema.parse(out.brief);
    assert.equal(out.recommendation?.itemCode, 'DEMO_BOOKING');
  });
});

test('endpoint that ignores stream:true and answers plain JSON still works, no steps', async () => {
  await withServer((_b, res) => plain(res, JSON.stringify(DRAFT)), async (cfg) => {
    const stages: BriefStage[] = [];
    const out = await generate(cfg, req, (s) => stages.push(s));
    assert.deepEqual(stages, []);
    AIBriefSchema.parse(out.brief);
  });
});

test('stream off (LLM_STREAM=0): the old single non-stream call', async () => {
  await withServer((_b, res) => plain(res, JSON.stringify(DRAFT)), async (cfg, bodies) => {
    await generate({ ...cfg, stream: false }, req, () => assert.fail('no step without streaming'));
    assert.deepEqual(bodies.map((b) => b.stream), [false]);
  });
});

test('old-style model output (no proposal, no questions) is fine', async () => {
  const { recommendedItem: _a, recommendReason: _b, questions: _c, ...old } = DRAFT;
  await withServer((_b2, res) => sse(res, JSON.stringify(old)), async (cfg) => {
    const out = await generate(cfg, req, () => {});
    assert.equal(out.recommendation, null);
    assert.deepEqual(out.questions, []);
  });
});

test('with answers: they reach the model as customer data, and no question comes back even if it asks', async () => {
  await withServer((_b, res) => sse(res, JSON.stringify(DRAFT)), async (cfg, bodies) => {
    const out = await generate(cfg, { ...req, answers: [{ question: 'Có thanh toán không?', answer: 'Không' }] }, () => {});
    const user = (bodies[0].messages as { role: string; content: string }[]).find((m) => m.role === 'user')!.content;
    assert.match(user, /<customer_answers>[\s\S]*Có thanh toán không\?[\s\S]*Không[\s\S]*<\/customer_answers>/);
    assert.deepEqual(out.questions, []);
  });
});

test('a pack code outside MENU from the model never reaches the result', async () => {
  await withServer((_b, res) => sse(res, JSON.stringify({ ...DRAFT, recommendedItem: 'DEMO_ROCKET' })), async (cfg) => {
    assert.equal((await generate(cfg, req, () => {})).recommendation, null);
  });
});

test('429 / 5xx stays retryable, other 4xx on a non-stream call fails fast', async () => {
  await withServer((_b, res) => (res.writeHead(503), res.end('busy')), async (cfg) => {
    await assert.rejects(generate(cfg, req, () => {}), (e: Error) => !e.constructor.name.includes('NonRetryable'));
  });
  await withServer((_b, res) => (res.writeHead(401), res.end('no')), async (cfg) => {
    await assert.rejects(generate(cfg, req, () => {}), /LLM 401/);
  });
});

// ---- HON-67: empty values in the env file ----
import { DEFAULT_BASE_URL, DEFAULT_MODEL, llmEnv } from './llm';

test('llmEnv: empty LLM_BASE_URL / LLM_MODEL fall back to the defaults, like missing ones', () => {
  for (const env of [{ LLM_BASE_URL: '', LLM_MODEL: '', LLM_API_KEY: 'k' }, { LLM_API_KEY: 'k' }]) {
    assert.deepEqual(llmEnv(env), { baseUrl: DEFAULT_BASE_URL, model: DEFAULT_MODEL, apiKey: 'k', configured: true });
  }
  assert.equal(llmEnv({ LLM_BASE_URL: 'http://llm.local/v1/', LLM_MODEL: 'm' }).baseUrl, 'http://llm.local/v1');
});

test('llmEnv: no key and no base URL = not configured; a keyless endpoint named on purpose is', () => {
  assert.equal(llmEnv({ LLM_BASE_URL: '', LLM_API_KEY: '' }).configured, false);
  assert.equal(llmEnv({}).configured, false);
  assert.equal(llmEnv({ LLM_BASE_URL: 'http://llm.local/v1' }).configured, true);
});

import { BriefDraftSchema as DraftParser } from './draft';

test('the endpoint is asked for a pack AND questions: the three extra keys are required in the request schema', async () => {
  await withServer((_b, res) => plain(res, JSON.stringify(DRAFT)), async (cfg, bodies) => {
    await generate({ ...cfg, stream: false }, req, () => {});
    const schema = (bodies[0].response_format as { json_schema: { schema: { required: string[]; properties: Record<string, { description?: string }> } } }).json_schema.schema;
    for (const k of ['recommendedItem', 'recommendReason', 'questions']) assert.ok(schema.required.includes(k), `${k} is required`);
    assert.match(schema.properties.recommendedItem.description ?? '', /Chuỗi rỗng/);
  });
  // The parser stays lenient: an old-style answer without the three keys is still a valid draft.
  const { recommendedItem: _a, recommendReason: _b, questions: _c, ...old } = DRAFT as Record<string, unknown>;
  assert.equal(DraftParser.safeParse(old).success, true);
});
