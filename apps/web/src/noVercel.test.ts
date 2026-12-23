// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Travel OS has one host: Netlify, built by GitHub Actions (decision 0003, #124). These pin that
// the old host is gone, and that the model SDK is not shipped with the web app.

const root = join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

/** Places that may name the old host: they record what happened and are not edited afterwards. */
const HISTORY = [/^docs\/decisions\//, /^supabase\/migrations\//, /^CHANGELOG/i];
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf)$/i;

describe('the repository after leaving Vercel (#124)', () => {
  it('has no vercel.json and no api/ directory', () => {
    expect(existsSync(join(root, 'vercel.json'))).toBe(false);
    expect(existsSync(join(root, 'api'))).toBe(false);
  });

  it('names the old host only in decision records and migrations', () => {
    const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
      .split('\n')
      .filter((f) => f && existsSync(join(root, f)) && !BINARY.test(f))
      .filter((f) => f !== 'apps/web/src/noVercel.test.ts')
      .filter((f) => !HISTORY.some((h) => h.test(f)));
    const hits = files.filter((f) => /vercel/i.test(read(f)));
    expect(hits).toEqual([]);
  });

  it('keeps the model SDK out of the web app’s dependencies: only the server function and scripts use it', () => {
    const pkg = JSON.parse(read('package.json')) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(pkg.dependencies['@anthropic-ai/sdk']).toBeUndefined();
    expect(pkg.devDependencies['@anthropic-ai/sdk']).toBeDefined();
  });
});
