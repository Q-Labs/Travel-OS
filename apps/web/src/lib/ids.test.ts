import { describe, expect, it } from 'vitest';
import { newId } from './ids';

describe('newId', () => {
  it('starts with the prefix and is different every time', () => {
    const a = newId('tr');
    const b = newId('tr');
    expect(a).toMatch(/^tr-[0-9a-f-]{36}$/);
    expect(a).not.toBe(b);
  });
});
