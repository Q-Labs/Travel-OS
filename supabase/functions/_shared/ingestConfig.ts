/**
 * The inbox ingest function's configuration, read in one place: the webhook
 * secret, the model provider and its key, and the model's name. Nothing else
 * reads the environment, and no other file names a model.
 */

/** The model used unless `INGEST_MODEL` says otherwise. */
export const DEFAULT_MODEL = 'claude-haiku-4-5-20251001';

/** Everything the ingest function needs from its environment. */
export interface IngestConfig {
  /** What a webhook must present; the function refuses every caller without one. */
  ingestSecret: string;
  provider: 'anthropic' | 'mock';
  /** Present when `provider` is `anthropic`. */
  anthropicApiKey: string | undefined;
  model: string;
}

/**
 * Reads the configuration from an environment lookup. Throws, naming the
 * variable, when something required is missing, so a misconfigured function
 * fails when it starts and not on its first email.
 */
export function loadIngestConfig(env: (name: string) => string | undefined): IngestConfig {
  const ingestSecret = env('INGEST_SECRET');
  if (!ingestSecret) throw new Error('INGEST_SECRET is not set');

  const provider = env('INGEST_MODEL_PROVIDER') ?? 'anthropic';
  if (provider !== 'anthropic' && provider !== 'mock') {
    throw new Error('INGEST_MODEL_PROVIDER must be "anthropic" or "mock"');
  }

  const anthropicApiKey = env('ANTHROPIC_API_KEY');
  if (provider === 'anthropic' && !anthropicApiKey) throw new Error('ANTHROPIC_API_KEY is not set');

  return { ingestSecret, provider, anthropicApiKey, model: env('INGEST_MODEL') ?? DEFAULT_MODEL };
}
