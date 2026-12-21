import { describe, expect, it } from 'vitest';
import { daysFrom, focusTopics, localDateKey, streakDays, weekdayName } from './stats.js';

describe('daysFrom and weekdayName', () => {
  it('lists every day in a range, across a month end', () => {
    expect(daysFrom('2026-11-29', '2026-12-02')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
    expect(daysFrom('2026-12-02', '2026-12-01')).toEqual([]);
  });

  it('names the weekday of a day', () => {
    expect(weekdayName('2026-12-17')).toBe('Thursday');
  });
});

describe('localDateKey', () => {
  it('uses the learner’s time zone, not UTC', () => {
    // 23:30 UTC on 31 Dec is already 1 Jan in Lagos (UTC+1).
    const t = new Date(Date.UTC(2026, 11, 31, 23, 30));
    expect(localDateKey(t, 'Africa/Lagos')).toBe('2027-01-01');
    expect(localDateKey(t, 'UTC')).toBe('2026-12-31');
  });
});

describe('streakDays', () => {
  it('counts consecutive days ending today', () => {
    expect(streakDays(['2027-01-03', '2027-01-04', '2027-01-05'], '2027-01-05')).toBe(3);
  });
  it('keeps the streak alive until today’s quiz is done', () => {
    expect(streakDays(['2027-01-03', '2027-01-04'], '2027-01-05')).toBe(2);
  });
  it('breaks on a missed day', () => {
    expect(streakDays(['2027-01-01', '2027-01-03'], '2027-01-05')).toBe(0);
    expect(streakDays(['2027-01-01', '2027-01-04', '2027-01-05'], '2027-01-05')).toBe(2);
  });
  it('ignores duplicates and order, and crosses month ends', () => {
    expect(streakDays(['2027-02-01', '2027-01-31', '2027-02-01'], '2027-02-01')).toBe(2);
  });
  it('is 0 with no quizzes', () => {
    expect(streakDays([], '2027-01-05')).toBe(0);
  });
});

describe('focusTopics', () => {
  const answers = [
    ...Array.from({ length: 4 }, (_, i) => ({ topicId: 'joins', topicName: 'SQL joins', correct: i === 0 })),
    ...Array.from({ length: 4 }, (_, i) => ({ topicId: 'state', topicName: 'React state', correct: i < 2 })),
    ...Array.from({ length: 4 }, () => ({ topicId: 'el', topicName: 'Expected loss', correct: true })),
    { topicId: 'rare', topicName: 'Rare', correct: false },
  ];
  it('lists the weakest topics first, skipping ones with too few answers or that are strong', () => {
    expect(focusTopics(answers)).toEqual([
      { topicId: 'joins', topicName: 'SQL joins', percent: 25, answered: 4 },
      { topicId: 'state', topicName: 'React state', percent: 50, answered: 4 },
    ]);
  });
  it('limits the list', () => {
    expect(focusTopics(answers, { limit: 1 })).toHaveLength(1);
  });
});

describe('streakDays on school days only', () => {
  it("doesn't break over a weekend without a test", () => {
    const weekday = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
    // Thursday 17 and Friday 18, then Monday 21 December 2026.
    expect(streakDays(['2026-12-17', '2026-12-18', '2026-12-21'], '2026-12-21', weekday)).toBe(3);
    expect(streakDays(['2026-12-17', '2026-12-18', '2026-12-21'], '2026-12-21')).toBe(1);
    // Monday morning, before the test: Friday's streak still counts.
    expect(streakDays(['2026-12-17', '2026-12-18'], '2026-12-21', weekday)).toBe(2);
  });
});
