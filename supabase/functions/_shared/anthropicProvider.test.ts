// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createAnthropicProvider } from './anthropicProvider.ts';

const request = { system: 'sys', user: 'usr', maxTokens: 99 };

function fakeClient(message: unknown) {
  const create = vi.fn(async () => message);
  return { client: { messages: { create } } as never, create };
}

describe('createAnthropicProvider', () => {
  it('sends the model it was given, the limit and the two prompts', async () => {
    const { client, create } = fakeClient({ content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 2 } });
    await createAnthropicProvider({ client, model: 'the-model' }).complete(request);
    expect(create).toHaveBeenCalledWith({
      model: 'the-model',
      max_tokens: 99,
      system: 'sys',
      messages: [{ role: 'user', content: 'usr' }],
    });
  });

  it('returns the text and the tokens used', async () => {
    const { client } = fakeClient({ content: [{ type: 'text', text: 'hello' }], usage: { input_tokens: 10, output_tokens: 4 }, stop_reason: 'end_turn' });
    expect(await createAnthropicProvider({ client, model: 'm' }).complete(request)).toEqual({
      text: 'hello',
      usage: { inputTokens: 10, outputTokens: 4 },
      stopReason: 'end_turn',
    });
  });

  it('leaves the stop reason out when the API gives none', async () => {
    const { client } = fakeClient({ content: [], usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: null });
    expect(await createAnthropicProvider({ client, model: 'm' }).complete(request)).not.toHaveProperty('stopReason', expect.anything());
  });

  it('reads a reply with no text block as empty text', async () => {
    const { client } = fakeClient({ content: [{ type: 'tool_use', id: 't', name: 'f', input: {} }], usage: { input_tokens: 1, output_tokens: 1 } });
    expect((await createAnthropicProvider({ client, model: 'm' }).complete(request)).text).toBe('');
    const { client: empty } = fakeClient({ content: [], usage: { input_tokens: 1, output_tokens: 1 } });
    expect((await createAnthropicProvider({ client: empty, model: 'm' }).complete(request)).text).toBe('');
  });

  it('lets an API error through for the handler to deal with', async () => {
    const client = { messages: { create: vi.fn().mockRejectedValue(new Error('overloaded')) } } as never;
    await expect(createAnthropicProvider({ client, model: 'm' }).complete(request)).rejects.toThrow('overloaded');
  });
});
