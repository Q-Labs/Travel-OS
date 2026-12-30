import { z } from 'zod';

const secretKeys = z.object({
  edge_functions: z.string().min(1).optional(),
  default: z.string().min(1).optional(),
});

/** The variable's keys, or nothing when it is missing or is not what Supabase documents. */
function parseKeys(value: string | undefined): z.infer<typeof secretKeys> {
  try {
    return secretKeys.parse(JSON.parse(value ?? ''));
  } catch {
    // The parser's message can quote the value, which is a secret, so it is dropped.
    return {};
  }
}

/**
 * The Supabase secret key the functions use, which bypasses row-level security. Supabase gives
 * every function `SUPABASE_SECRET_KEYS`, a JSON object of the project's secret keys by name. The
 * key named `edge_functions` comes first, so it can be rotated without touching another
 * component; `default`, which every project starts with, is used when there is none. Throws,
 * naming the variable, when neither is there, so a function without a key does not start.
 */
export function supabaseSecretKey(env: (name: string) => string | undefined): string {
  const keys = parseKeys(env('SUPABASE_SECRET_KEYS'));
  const key = keys.edge_functions ?? keys.default;
  if (!key) throw new Error('SUPABASE_SECRET_KEYS holds no key named "edge_functions" or "default"');
  return key;
}
