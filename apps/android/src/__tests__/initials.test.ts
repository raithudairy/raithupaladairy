import { describe, expect, it } from 'vitest';
import { getInitials } from '@raithupaladairy/shared';

describe('getInitials', () => {
  it('takes the first letter of every word for multi-word names', () => {
    expect(getInitials('Bandike Shiva Kumar')).toBe('BSK');
    expect(getInitials('Ravi Kumar')).toBe('RK');
    expect(getInitials('  sri   rama   krishna  rao ')).toBe('SRKR');
  });

  it('keeps up to two characters for single-word names', () => {
    expect(getInitials('Raju')).toBe('RA');
    expect(getInitials('A')).toBe('A');
  });

  it('returns fallback when name is empty or whitespace', () => {
    expect(getInitials('')).toBe('RP');
    expect(getInitials('   ', 'AD')).toBe('AD');
  });
});
