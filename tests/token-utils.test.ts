import { describe, it, expect } from 'vitest';
import { applyPersonalizationTokens } from '@/lib/utils';

describe('applyPersonalizationTokens', () => {
  it('replaces {{first_name}} and {Company}', () => {
    const contact = { first_name: 'Ava', company: 'Acme' };
    const input = 'Hi {{first_name}} from {Company}!';
    const out = applyPersonalizationTokens(input, contact);
    expect(out).toBe('Hi Ava from Acme!');
  });

  it('handles missing fields gracefully', () => {
    const contact = { first_name: '', company: '' };
    const input = 'Hello {{first_name}} at {{company}}';
    const out = applyPersonalizationTokens(input, contact);
    expect(out).toBe('Hello  at ');
  });
});


