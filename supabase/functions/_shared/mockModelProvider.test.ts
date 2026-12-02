// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mockModelProvider } from './mockModelProvider.ts';

const request = { system: 's', user: 'u', maxTokens: 10 };

describe('mockModelProvider', () => {
  it('answers with a fixed reply and remembers the requests', async () => {
    const provider = mockModelProvider('{"a":1}');
    expect(await provider.complete(request)).toEqual({ text: '{"a":1}' });
    expect(provider.requests).toEqual([request]);
  });

  it('can also report usage, a stop reason and attempts, as the real adapters do', async () => {
    const extra = { usage: { inputTokens: 3, outputTokens: 4 }, stopReason: 'max_tokens', attempts: 2 };
    expect(await mockModelProvider('x', extra).complete(request)).toEqual({ text: 'x', ...extra });
  });

  it('can compute the reply, or throw', async () => {
    expect((await mockModelProvider((r) => r.user + '!').complete(request)).text).toBe('u!');
    await expect(mockModelProvider(() => { throw new Error('down'); }).complete(request)).rejects.toThrow('down');
  });

  it('answers a reply that goes to review when nothing was set up, so a local run never files anything', async () => {
    const { text } = await mockModelProvider().complete(request);
    expect(JSON.parse(text)).toMatchObject({ suggested_trip: null, suggested_confidence: 0 });
  });
});
