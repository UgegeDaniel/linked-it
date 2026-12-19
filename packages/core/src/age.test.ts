import { describe, expect, it } from 'vitest';
import { ageBand, ageOn, needsParentApproval } from './age.js';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('ageOn', () => {
  it('counts a birthday not yet reached this year', () => {
    expect(ageOn(d('2000-12-19'), d('2026-12-18'))).toBe(25);
  });
  it('counts a birthday on the day', () => {
    expect(ageOn(d('2000-12-18'), d('2026-12-18'))).toBe(26);
  });
});

describe('ageBand', () => {
  const today = d('2026-12-18');
  it('blocks under 13', () => {
    expect(ageBand(d('2014-01-01'), today)).toBe('under13');
  });
  it('makes 13 a student', () => {
    expect(ageBand(d('2013-12-18'), today)).toBe('student');
  });
  it('keeps 20 year olds on the student sign-up', () => {
    expect(ageBand(d('2005-12-19'), today)).toBe('student');
  });
  it('makes 21 and over an adult learner', () => {
    expect(ageBand(d('2005-12-18'), today)).toBe('adult');
  });
  it('rejects a date of birth in the future', () => {
    expect(() => ageBand(d('2027-01-01'), today)).toThrow();
  });
});

describe('needsParentApproval', () => {
  const today = d('2026-12-18');
  it('is true under 18', () => {
    expect(needsParentApproval(d('2008-12-19'), today)).toBe(true);
  });
  it('is false from 18', () => {
    expect(needsParentApproval(d('2008-12-18'), today)).toBe(false);
  });
});
