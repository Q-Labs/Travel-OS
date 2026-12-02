// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_MODEL, loadIngestConfig } from './ingestConfig.ts';

const env = (values: Record<string, string>) => (name: string) => values[name];

describe('loadIngestConfig', () => {
  it('reads the secret, the key and the default model', () => {
    expect(loadIngestConfig(env({ INGEST_SECRET: 's', ANTHROPIC_API_KEY: 'k' }))).toEqual({
      ingestSecret: 's',
      provider: 'anthropic',
      anthropicApiKey: 'k',
      model: DEFAULT_MODEL,
    });
  });

  it('lets the environment choose the model', () => {
    expect(
      loadIngestConfig(env({ INGEST_SECRET: 's', ANTHROPIC_API_KEY: 'k', INGEST_MODEL: 'other-model' })).model,
    ).toBe('other-model');
  });

  it('needs no key for the mock provider, which is how the function runs locally without one', () => {
    expect(loadIngestConfig(env({ INGEST_SECRET: 's', INGEST_MODEL_PROVIDER: 'mock' }))).toMatchObject({
      provider: 'mock',
      anthropicApiKey: undefined,
    });
  });

  it('refuses to start without the webhook secret, naming it', () => {
    expect(() => loadIngestConfig(env({ ANTHROPIC_API_KEY: 'k' }))).toThrow(/INGEST_SECRET/);
  });

  it('refuses to start the real provider without a key, naming it', () => {
    expect(() => loadIngestConfig(env({ INGEST_SECRET: 's' }))).toThrow(/ANTHROPIC_API_KEY/);
  });

  it('refuses an unknown provider', () => {
    expect(() => loadIngestConfig(env({ INGEST_SECRET: 's', INGEST_MODEL_PROVIDER: 'gpt' }))).toThrow(
      /INGEST_MODEL_PROVIDER/,
    );
  });
});
