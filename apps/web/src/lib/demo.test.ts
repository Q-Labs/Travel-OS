import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Demo mode is a build-time value read from VITE_DEMO, on only when it is
// exactly "true". It is fixed when the module is first evaluated, so each case
// resets the module registry and imports it again under the environment it wants.

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadDemo(value: string | undefined) {
  vi.resetModules();
  vi.stubEnv('VITE_DEMO', value);
  return (await import('./demo')).DEMO;
}

describe('DEMO', () => {
  it('is on only when VITE_DEMO is exactly true', async () => {
    expect(await loadDemo('true')).toBe(true);
  });

  it.each([undefined, '', 'TRUE', '1', 'yes', 'false'])('is off when VITE_DEMO is %j', async (value) => {
    expect(await loadDemo(value)).toBe(false);
  });
});

describe('the source of DEMO', () => {
  it('reads the variable with dot access and compares it in place, which is what lets the bundler drop the demo code from a normal build', () => {
    // Vite replaces `import.meta.env.VITE_DEMO` at build time but not
    // `import.meta.env['VITE_DEMO']`, and a helper hides the comparison. Either
    // keeps the demo code and its sample data in a production bundle.
    const source = readFileSync(join(__dirname, 'demo.ts'), 'utf8');
    expect(source).toContain("export const DEMO = import.meta.env.VITE_DEMO === 'true';");
  });
});
