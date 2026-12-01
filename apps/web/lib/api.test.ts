import assert from 'node:assert/strict';
import { test } from 'node:test';

// API_URL is read when the module loads: set it first, then import lazily.
process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
const requestBrief: typeof import('./api').requestBrief = (...a) => import('./api').then((m) => m.requestBrief(...a));

const JOB = '11111111-1111-4111-8111-111111111111';
const job = (status: string) => ({ id: JOB, status, stage: null, brief: null, error: null });

/** fetch stand-in: the brief stays PENDING; records every call. */
function fakeFetch() {
  const calls: { url: string; method: string }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET' });
    const body = url.endsWith('/cancel') ? job('CANCELLED') : job('PENDING');
    return new Response(JSON.stringify(body), { status: url.endsWith('/v1/briefs') ? 202 : 200 });
  }) as typeof fetch;
  return calls;
}

test('HON-73: "Dừng" while the AI is writing also cancels the job on the server, once', async () => {
  const calls = fakeFetch();
  const c = new AbortController();
  const run = requestBrief({ prompt: 'Spa cần đặt lịch', templateId: null, framework: 'Next.js' }, c.signal);
  await new Promise((r) => setTimeout(r, 20)); // job created, first poll waiting
  c.abort();
  await assert.rejects(run);
  await new Promise((r) => setTimeout(r, 0));
  const cancels = calls.filter((x) => x.url === `http://api.test/v1/briefs/${JOB}/cancel`);
  assert.deepEqual(cancels, [{ url: `http://api.test/v1/briefs/${JOB}/cancel`, method: 'POST' }]);
});

test('HON-73: a brief that finishes normally sends no cancel, and a cancelled job is not taken as a brief', async () => {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(job('CANCELLED')), { status: 200 });
  }) as typeof fetch;
  const c = new AbortController();
  await assert.rejects(requestBrief({ prompt: 'x', templateId: null, framework: 'Next.js' }, c.signal), /brief failed/);
  c.abort(); // after the run ended: nothing more is sent
  assert.equal(calls.some((u) => u.endsWith('/cancel')), false);
});

test('HON-67: "Dừng" before the job id is known still cancels the job once it has been created', async () => {
  const calls: { url: string; method: string; aborted: boolean }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    await new Promise((r) => setTimeout(r, 30)); // the create request is still on its way when "Dừng" is pressed
    calls.push({ url, method: init?.method ?? 'GET', aborted: !!init?.signal?.aborted });
    return new Response(JSON.stringify(job(url.endsWith('/cancel') ? 'CANCELLED' : 'PENDING')), { status: 200 });
  }) as typeof fetch;
  const c = new AbortController();
  const run = requestBrief({ prompt: 'Spa cần đặt lịch', templateId: null, framework: 'Next.js' }, c.signal);
  await new Promise((r) => setTimeout(r, 5));
  c.abort();
  await assert.rejects(run);
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(calls.map((x) => `${x.method} ${x.url.replace('http://api.test', '')}`), ['POST /v1/briefs', `POST /v1/briefs/${JOB}/cancel`]);
});
