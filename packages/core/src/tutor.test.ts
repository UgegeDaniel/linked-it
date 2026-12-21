import { describe, expect, it } from 'vitest';
import { splitEvenly, splitWeighted } from './quiz.js';
import { isTestDay, isTutorCode, normaliseTutorCode, oldEnoughToTutor, TUTOR_CODE_ALPHABET, tutorCodeFrom } from './tutor.js';

describe('splitWeighted', () => {
  const five = ['english', 'maths', 'physics', 'chemistry', 'biology'];

  it('gives subjects for more practice twice the share, as in the design (40: 11, 11, 6, 6, 6)', () => {
    const split = splitWeighted(40, ['maths', 'chemistry', 'english', 'physics', 'biology'], ['maths', 'chemistry']);
    expect(split.map((s) => s.count)).toEqual([11, 11, 6, 6, 6]);
  });

  it('is the even split without focus', () => {
    for (const total of [30, 40, 60, 90, 7]) expect(splitWeighted(total, five)).toEqual(splitEvenly(total, five));
  });

  it('always adds up, and ignores focus on subjects not in the list', () => {
    for (const total of [30, 40, 60, 90]) {
      const split = splitWeighted(total, five, ['maths', 'history']);
      expect(split.reduce((a, s) => a + s.count, 0)).toBe(total);
    }
    expect(splitWeighted(10, [])).toEqual([]);
  });
});

describe('test days', () => {
  it('has a test every day, or Monday to Friday on school days only', () => {
    // 2026-12-19 is a Saturday, 2026-12-21 a Monday.
    expect(isTestDay('2026-12-19', 'every')).toBe(true);
    expect(isTestDay('2026-12-19', 'school')).toBe(false);
    expect(isTestDay('2026-12-20', 'school')).toBe(false);
    expect(isTestDay('2026-12-21', 'school')).toBe(true);
  });
});

describe('tutors', () => {
  it('must be 18 or over', () => {
    const today = new Date('2026-12-21T00:00:00Z');
    expect(oldEnoughToTutor(new Date('2008-12-21T00:00:00Z'), today)).toBe(true);
    expect(oldEnoughToTutor(new Date('2008-12-22T00:00:00Z'), today)).toBe(false);
  });

  it('makes six-character codes from an alphabet without 0, O, 1 or I', () => {
    const code = tutorCodeFrom(new Uint8Array([0, 31, 32, 255, 100, 7]));
    expect(code).toHaveLength(6);
    expect(isTutorCode(code)).toBe(true);
    expect(TUTOR_CODE_ALPHABET).not.toMatch(/[0O1I]/);
    expect(isTutorCode('EB7K2O')).toBe(false);
    expect(normaliseTutorCode(' eb7-k2q ')).toBe('EB7K2Q');
  });
});
