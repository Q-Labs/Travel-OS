import { z } from 'zod';
import { bookingCategorySchema } from '../../../apps/web/src/lib/schemas.ts';
import { fail, ok, type Result } from '../../../apps/web/src/lib/result.ts';

/** A reading with at least this confidence is filed as parsed; below it, the item waits for review. */
export const REVIEW_THRESHOLD = 0.5;

/** What the model read out of a forwarded email, checked. A missing optional field is already its default. */
export interface ParsedEmail {
  vendor: string;
  type: z.infer<typeof bookingCategorySchema>;
  title: string;
  dates: string;
  /** Null when the email carries no price. */
  cost: number | null;
  confirmation: string | null;
  /** Null, or the id of one of the trips the model was shown. */
  suggested_trip: string | null;
  /** From 0 to 1; 0 when the model gave none. */
  suggested_confidence: number;
}

/** The schema for one reply. It needs the trips the model was shown: a suggestion outside them is refused. */
function replySchema(tripIds: readonly string[]) {
  return z.object({
    vendor: z.string(),
    type: bookingCategorySchema,
    title: z.string(),
    dates: z.string(),
    cost: z.number().nullable(),
    confirmation: z.string().nullish().transform((v) => v ?? null),
    suggested_trip: z
      .string()
      .nullish()
      .transform((v) => v ?? null)
      .refine((v) => v === null || tripIds.includes(v), 'is not one of the trips offered'),
    // Refused, not clamped: a confidence of 1.5 is a model that ignored the instructions.
    suggested_confidence: z.number().min(0).max(1).nullish().transform((v) => v ?? 0),
  });
}

/** Models sometimes wrap JSON in a code fence the prompt asked them not to add, or lose the closing one at the token limit. */
function stripFence(text: string): string {
  return text.replace(/^\s*```[a-zA-Z]*\s*/, '').replace(/\s*```\s*$/, '').trim();
}

/**
 * Checks the model's reply before anything is written. A reply that does not
 * check is a failure whose message names the fields at fault and nothing the
 * model wrote, so it can be shown on the inbox item without carrying the
 * email's text (or an injected instruction) along with it.
 */
export function parseModelReply(text: string, tripIds: readonly string[]): Result<ParsedEmail> {
  let json: unknown;
  try {
    json = JSON.parse(stripFence(text));
  } catch {
    // The parser's own message quotes the text, so it is not passed on.
    return fail('invalid', 'The reply was not valid JSON');
  }
  const checked = replySchema(tripIds).safeParse(json);
  if (checked.success) return ok(checked.data);
  const fields = checked.error.issues
    .map((issue) => `${issue.path.join('.') || 'reply'}: ${issue.message}`)
    .join('; ');
  return fail('invalid', `The reply did not match the expected shape: ${fields}`);
}
