import type Anthropic from '@anthropic-ai/sdk';
import type { ModelProvider } from './modelProvider.ts';

/** The model provider backed by Anthropic's Messages API. The model name comes from the configuration, never from here. */
export function createAnthropicProvider({
  client,
  model,
}: {
  client: Pick<Anthropic, 'messages'>;
  model: string;
}): ModelProvider {
  return {
    async complete({ system, user, maxTokens }) {
      const message = await client.messages.create({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: user }],
      });
      const first = message.content[0];
      return {
        text: first?.type === 'text' ? first.text : '',
        usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
        ...(message.stop_reason ? { stopReason: message.stop_reason } : {}),
      };
    },
  };
}
