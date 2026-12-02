import type { ModelRequest } from './modelProvider.ts';

/** The email as the function received it. */
export interface EmailToParse {
  subject: string;
  from: string;
  text: string;
}

/** Words the prompt needs of a trip: enough to suggest one, nothing else. */
export type TripOffer = Record<string, unknown> & { id: string };

/** How long a parsed reply may be. */
export const MAX_REPLY_TOKENS = 512;

/** Builds the model request for one email and the trips it may be filed under. */
export function buildPrompt(email: EmailToParse, trips: readonly TripOffer[]): ModelRequest {
  return {
    maxTokens: MAX_REPLY_TOKENS,
    system:
      'You are a travel confirmation email parser. Extract booking details and suggest which trip this belongs to. Return JSON only — no prose, no code fences.',
    user: `Email subject: ${email.subject}\nFrom: ${email.from}\nBody:\n${email.text}\n\nActive trips:\n${JSON.stringify(trips)}\n\nReturn JSON with keys: vendor, type (flight|lodging|transport|activity|dining|other), title, dates, cost (number), confirmation (string|null), suggested_trip (trip id|null), suggested_confidence (0-1).`,
  };
}
