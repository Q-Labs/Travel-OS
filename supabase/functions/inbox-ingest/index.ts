// Not covered by Vitest: this file runs only on Deno, and holds nothing but the wiring.
// The handler it serves is in `_shared/inboxIngest.ts`, which is.
import Anthropic from '@anthropic-ai/sdk';
import { createClient } from '@supabase/supabase-js';
import { createAnthropicProvider } from '../_shared/anthropicProvider.ts';
import { loadIngestConfig } from '../_shared/ingestConfig.ts';
import { createIngestHandler } from '../_shared/inboxIngest.ts';
import { mockModelProvider } from '../_shared/mockModelProvider.ts';
import { supabaseInboxStore } from '../_shared/supabaseInboxStore.ts';

// Throws, naming the variable, when a secret is missing: the function does not start half-configured.
const config = loadIngestConfig((name) => Deno.env.get(name));

Deno.serve(
  createIngestHandler({
    store: supabaseInboxStore(
      // The platform provides both values to every Edge Function.
      createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''),
    ),
    provider:
      config.provider === 'mock'
        ? mockModelProvider()
        : createAnthropicProvider({ client: new Anthropic({ apiKey: config.anthropicApiKey }), model: config.model }),
    secret: config.ingestSecret,
    now: () => new Date(),
  }),
);
