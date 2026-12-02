import type { ModelProvider, ModelReply, ModelRequest } from './modelProvider.ts';

/** A reading that goes to review: no trip, no confidence. What a local run with no key answers, so it never files anything. */
const REVIEW_REPLY = JSON.stringify({
  vendor: 'Mock vendor', type: 'other', title: 'Mock provider reply', dates: '',
  cost: null, confirmation: null, suggested_trip: null, suggested_confidence: 0,
});

/**
 * A model that answers from a fixed string, or from a function of the request
 * (which may throw, as a failing API does), and remembers what it was asked.
 * `extra` is what a real adapter would add: usage, a stop reason, attempts.
 */
export function mockModelProvider(
  reply: string | ((request: ModelRequest) => string) = REVIEW_REPLY,
  extra: Omit<ModelReply, 'text'> = {},
): ModelProvider & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async complete(request): Promise<ModelReply> {
      requests.push(request);
      return { text: typeof reply === 'string' ? reply : reply(request), ...extra };
    },
  };
}
