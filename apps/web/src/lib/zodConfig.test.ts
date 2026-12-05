import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { forbidCodeGeneration } from './zodConfig';

describe('forbidCodeGeneration', () => {
  it('is already in effect once the module is imported, so schemas built later never probe for eval', () => {
    expect(z.config().jitless).toBe(true);
  });

  it('turns off zod’s runtime code generation, which a Content-Security-Policy without eval reports as a violation', () => {
    z.config({ jitless: false });
    forbidCodeGeneration();
    expect(z.config().jitless).toBe(true);
  });

  it('still parses with it off', () => {
    const schema = z.object({ id: z.string(), n: z.number() });
    expect(schema.parse({ id: 'a', n: 1 })).toEqual({ id: 'a', n: 1 });
    expect(schema.safeParse({ id: 'a', n: 'x' }).success).toBe(false);
  });

  it('is the first import of the app’s entry point: zod probes when a schema is built, and imports run in order', () => {
    const main = readFileSync(join(__dirname, '..', 'main.tsx'), 'utf8');
    const firstImport = /^import .*$/m.exec(main)?.[0];
    expect(firstImport).toMatch(/^import '\.\/lib\/zodConfig';$/);
  });
});
