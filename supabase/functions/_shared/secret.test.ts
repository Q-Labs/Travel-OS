// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { secretsMatch } from './secret.ts';

describe('secretsMatch', () => {
  it('accepts the same secret', () => {
    expect(secretsMatch('s3cret', 's3cret')).toBe(true);
  });

  it('refuses a different secret of the same length', () => {
    expect(secretsMatch('s3cret', 's3creT')).toBe(false);
  });

  it('refuses a longer or shorter one, including one that starts with the secret', () => {
    expect(secretsMatch('s3cret', 's3cret!')).toBe(false);
    expect(secretsMatch('s3cret!', 's3cret')).toBe(false);
    expect(secretsMatch('s3cret', '')).toBe(false);
  });

  it('refuses everything when no secret is configured', () => {
    expect(secretsMatch('', '')).toBe(false);
    expect(secretsMatch(undefined, 'anything')).toBe(false);
  });
});
