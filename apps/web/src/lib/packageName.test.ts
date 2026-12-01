import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The product keeps its in-app name; the package and the lockfile's root entry carry the
// infrastructure name (#176).
describe('package name', () => {
  it('is airtight in package.json and in the lockfile root', () => {
    const read = (file: string) => JSON.parse(readFileSync(join(__dirname, '../../../..', file), 'utf8'));
    const lock = read('package-lock.json');
    expect(read('package.json').name).toBe('airtight');
    expect(lock.name).toBe('airtight');
    expect(lock.packages[''].name).toBe('airtight');
  });
});
