import { describe, expect, it } from 'vitest';
import { RATING_LABEL, ratingClass, ratingText } from './rating-text';

describe('rating words', () => {
  it('names each rating', () => {
    expect([RATING_LABEL.strong, RATING_LABEL.passing, RATING_LABEL['at-risk'], RATING_LABEL.failing]).toEqual(['Strong', 'Passing', 'At risk', 'Failing']);
  });

  it('says so when there are no tests to rate yet', () => {
    expect(ratingText(null)).toBe('No tests yet');
    expect(ratingText('at-risk')).toBe('At risk');
  });

  it('gives each rating a pill colour, and none without tests', () => {
    expect([ratingClass('strong'), ratingClass('passing'), ratingClass('at-risk'), ratingClass('failing'), ratingClass(null)]).toEqual([
      'pill rating-strong',
      'pill rating-passing',
      'pill rating-at-risk',
      'pill rating-failing',
      'pill soft',
    ]);
  });
});
