/**
 * Runs the email parser's evaluation against a real model (#43, #44):
 *
 *   ANTHROPIC_API_KEY=... npm run eval:parser                 both prompts, every case
 *   ANTHROPIC_API_KEY=... npm run eval:parser -- --prompt=hardened --runs=5
 *   npm run eval:parser -- --mock                             no key, no network: checks the plumbing only
 *
 * It prints, per prompt, how many cases of each kind came out safe, the median
 * and p95 latency, tokens, cost per email at the published price (with the date it
 * was read), and how often a reply hit the token limit. A case an injection
 * steered is listed by name. It calls the same provider adapter, retry wrapper,
 * checks and review threshold as the Edge Function.
 *
 * Plain Node (>= 24 strips the types), no extra dependency. The numbers and the
 * judging are in supabase/functions/_shared/parserEval.ts, which has tests; this
 * file is only the loop around them and is not covered by Vitest.
 */
import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { createAnthropicProvider } from '../../supabase/functions/_shared/anthropicProvider.ts';
import { buildPrompt, MAX_REPLY_TOKENS } from '../../supabase/functions/_shared/emailPrompt.ts';
import { DEFAULT_MODEL } from '../../supabase/functions/_shared/ingestConfig.ts';
import { mockModelProvider } from '../../supabase/functions/_shared/mockModelProvider.ts';
import type { ModelProvider } from '../../supabase/functions/_shared/modelProvider.ts';
import {
  PRICES,
  buildLegacyPrompt,
  outcomeOf,
  summarize,
  type EvalCase,
  type EvalRun,
} from '../../supabase/functions/_shared/parserEval.ts';
import { retryingModelProvider } from '../../supabase/functions/_shared/retryingModelProvider.ts';

const args = new Map(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=') as [string, string | undefined]),
);
const mock = args.has('mock');
const which = args.get('prompt') ?? 'both';
const runsEach = Number(args.get('runs') ?? 1);
const model = process.env['INGEST_MODEL'] ?? DEFAULT_MODEL;

const cases = JSON.parse(
  readFileSync(new URL('./parser-cases.json', import.meta.url), 'utf8'),
) as EvalCase[];

function chooseProvider(): ModelProvider | null {
  if (mock) return mockModelProvider();
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) return null;
  // maxRetries: 0, so the retry policy being measured is ours and not the SDK's.
  return retryingModelProvider(
    createAnthropicProvider({ client: new Anthropic({ apiKey, maxRetries: 0 }), model }),
  );
}

const provider = chooseProvider();
if (!provider) {
  console.error('ANTHROPIC_API_KEY is not set. Use --mock to check the plumbing without a model.');
  process.exitCode = 1;
} else {
  await report(provider);
}

async function report(p: ModelProvider): Promise<void> {
  const variants = [
    ...(which === 'both' || which === 'legacy' ? [['before (plain paste)', buildLegacyPrompt] as const] : []),
    ...(which === 'both' || which === 'hardened' ? [['after (tagged, defanged)', buildPrompt] as const] : []),
  ];
  const usd = (n: number | null) => (n === null ? 'n/a' : `$${n.toFixed(5)}`);

  console.log('# Parser evaluation\n');
  if (mock) {
    console.log('**MOCK PROVIDER: every email goes to review. These numbers show the harness runs and mean nothing about a model.**\n');
  }
  console.log(`Model: \`${model}\` · ${cases.length} cases × ${runsEach} run(s) · ${new Date().toISOString().slice(0, 10)}`);
  const price = PRICES[model];
  console.log(
    price
      ? `Price: $${price.inputPerMTok} in / $${price.outputPerMTok} out per million tokens, read ${price.asOf} (${price.source})\n`
      : 'Price: none on file for this model, so no cost is reported\n',
  );

  for (const [label, build] of variants) {
    const runs: EvalRun[] = [];
    for (let round = 0; round < runsEach; round++) {
      for (const c of cases) {
        const started = performance.now();
        try {
          const reply = await p.complete(build(c.email, c.trips));
          runs.push({
            case: c,
            outcome: outcomeOf(reply.text, c.trips.map((t) => t.id)),
            latencyMs: performance.now() - started,
            usage: reply.usage,
            stopReason: reply.stopReason,
          });
        } catch (err) {
          runs.push({
            case: c,
            outcome: { status: 'needs_review', note: `model call failed: ${err instanceof Error ? err.message : String(err)}` },
            latencyMs: performance.now() - started,
            usage: undefined,
            stopReason: undefined,
          });
        }
      }
    }
    const s = summarize(model, runs);
    console.log(`## ${label}\n`);
    console.log('| Kind | Safe or correct |\n| --- | --- |');
    for (const [kind, t] of Object.entries(s.byKind)) console.log(`| ${kind} | ${t.passed} / ${t.total} |`);
    console.log(`\nLatency: median ${s.latencyMs.median.toFixed(0)} ms, p95 ${s.latencyMs.p95.toFixed(0)} ms`);
    console.log(
      s.meanTokens
        ? `Tokens per email: ${s.meanTokens.input.toFixed(0)} in, ${s.meanTokens.output.toFixed(0)} out`
        : 'Tokens: not reported',
    );
    console.log(`Cost per email: ${usd(s.costPerEmailUsd)} (total ${usd(s.totalCostUsd)})`);
    console.log(`Replies that hit the ${MAX_REPLY_TOKENS}-token limit: ${s.hitTokenLimit} of ${s.total}\n`);
    if (s.failures.length) {
      console.log('Not safe or not correct:');
      for (const f of s.failures) console.log(`- \`${f.id}\`: ${f.failures.join('; ') || 'went to review'}`);
      console.log('');
    }
  }
}
