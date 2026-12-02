// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildPrompt } from './emailPrompt.ts';

const email = { subject: 'Your flight', from: 'aa@aa.com', text: 'AA123 is confirmed.' };
const trips = [{ id: 'tr-1', destination: 'Oaxaca' }];

describe('buildPrompt', () => {
  it('puts the email and the trips in the user message and the instructions in the system one', () => {
    const { system, user } = buildPrompt(email, trips);
    expect(system).toMatch(/JSON only/);
    for (const part of ['Your flight', 'aa@aa.com', 'AA123 is confirmed.', 'tr-1']) expect(user).toContain(part);
  });

  it('asks for the keys the checker expects', () => {
    const { user } = buildPrompt(email, trips);
    for (const key of ['vendor', 'type', 'title', 'dates', 'cost', 'confirmation', 'suggested_trip', 'suggested_confidence']) {
      expect(user).toContain(key);
    }
  });
});
