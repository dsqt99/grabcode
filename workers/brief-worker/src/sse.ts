/** Server-sent events of a fetch body: yields the payload of each `data:` event (OpenAI-style streaming). */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const dec = new TextDecoder();
  let buf = '';
  const events = (flush: boolean) => {
    const out: string[] = [];
    const parts = buf.split(/\r?\n\r?\n/);
    buf = flush ? '' : (parts.pop() ?? '');
    for (const p of flush ? parts : parts) {
      const data = p
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).replace(/^ /, ''))
        .join('\n');
      if (data) out.push(data);
    }
    return out;
  };
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buf += dec.decode(chunk, { stream: true });
    yield* events(false);
  }
  buf += dec.decode();
  yield* events(true);
}
