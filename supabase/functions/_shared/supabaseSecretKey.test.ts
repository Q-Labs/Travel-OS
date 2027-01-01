// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { supabaseSecretKey } from './supabaseSecretKey.ts';

const env = (value: string | undefined) => (name: string) =>
  name === 'SUPABASE_SECRET_KEYS' ? value : undefined;

describe('supabaseSecretKey', () => {
  it("uses the functions' own key when the project has one", () => {
    expect(supabaseSecretKey(env('{"default":"a","edge_functions":"b"}'))).toBe('b');
  });

  it('uses the default key in a project with no key of their own', () => {
    expect(supabaseSecretKey(env('{"default":"a"}'))).toBe('a');
  });

  it.each([
    ['is not set', undefined],
    ['is not JSON', 'sb_secret_x'],
    ['is not an object of strings', '{"default":1}'],
    ['holds neither key', '{"other":"c"}'],
    ['holds an empty key', '{"default":""}'],
  ])('refuses to start when the variable %s, naming it', (_case, value) => {
    expect(() => supabaseSecretKey(env(value))).toThrow(/SUPABASE_SECRET_KEYS/);
  });

  it('never puts the value in the error', () => {
    expect(() => supabaseSecretKey(env('sb_secret_x'))).not.toThrow(/sb_secret_x/);
  });
});

describe('the functions', () => {
  it.each(['calendar-feed', 'inbox-ingest', 'insights-refresh'])('%s reads the new key', (name) => {
    const source = readFileSync(new URL(`../${name}/index.ts`, import.meta.url), 'utf8');
    expect(source).toContain('supabaseSecretKey(');
    expect(source).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
  });
});
