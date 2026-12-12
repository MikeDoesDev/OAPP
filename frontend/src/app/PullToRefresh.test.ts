import {describe, expect, it} from 'vitest';
import {OPEN, resist} from '@/app/PullToRefresh';

describe('resist (pull to refresh rubber band)', () => {
  it('stays put until the finger moves down', () => {
    expect(resist(0)).toBe(0);
    expect(resist(-40)).toBe(0);
  });

  it('follows the finger closely at first, then gives less and less', () => {
    expect(resist(10)).toBeGreaterThan(7);
    expect(resist(100) - resist(50)).toBeGreaterThan(resist(300) - resist(250));
  });

  it('opens the space after a deliberate pull, not a nudge, and never moves the page past 160 px', () => {
    expect(resist(60)).toBeLessThan(OPEN);
    expect(resist(170)).toBeGreaterThanOrEqual(OPEN);
    expect(resist(10_000)).toBeLessThan(160);
  });
});
