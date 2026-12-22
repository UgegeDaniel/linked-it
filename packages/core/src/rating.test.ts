import { describe, expect, it } from 'vitest';
import { DEFAULT_PASS_MARK, rate } from './rating.js';

describe('rating a score against a pass mark', () => {
  it('bands a score around the default mark of 50', () => {
    expect(DEFAULT_PASS_MARK).toBe(50);
    expect([65, 64, 50, 49, 40, 39, 0].map((p) => rate(p, 50))).toEqual(['strong', 'passing', 'passing', 'at-risk', 'at-risk', 'failing', 'failing']);
  });

  it('needs 100% for strong when the mark is above 85', () => {
    expect([rate(100, 90), rate(99, 90), rate(80, 90), rate(79, 90)]).toEqual(['strong', 'passing', 'at-risk', 'failing']);
  });

  it('has no rating without answers', () => {
    expect(rate(null, 50)).toBeNull();
  });
});
