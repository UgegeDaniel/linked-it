import { describe, expect, it } from 'vitest';
import { isMastered, nextDueDate, type AnswerRecord } from './repeats.js';

const at = (day: number, correct: boolean): AnswerRecord => ({
  questionId: 'q1',
  correct,
  answeredAt: new Date(Date.UTC(2027, 0, day)),
});
const day = (n: number) => new Date(Date.UTC(2027, 0, n));

describe('nextDueDate', () => {
  it('is null for a question never answered wrong', () => {
    expect(nextDueDate([at(1, true)])).toBeNull();
    expect(nextDueDate([])).toBeNull();
  });
  it('repeats 3 days after a wrong answer', () => {
    expect(nextDueDate([at(1, false)])).toEqual(day(4));
  });
  it('then 7 days, then 14 days, after each right repeat', () => {
    expect(nextDueDate([at(1, false), at(4, true)])).toEqual(day(11));
    expect(nextDueDate([at(1, false), at(4, true), at(11, true)])).toEqual(day(25));
  });
  it('restarts the ladder after a new wrong answer', () => {
    expect(nextDueDate([at(1, false), at(4, true), at(11, false)])).toEqual(day(14));
  });
  it('is null once all three repeats are right', () => {
    expect(nextDueDate([at(1, false), at(4, true), at(11, true), at(25, true)])).toBeNull();
  });
  it('does not depend on the order of the log', () => {
    expect(nextDueDate([at(4, true), at(1, false)])).toEqual(day(11));
  });
});

describe('isMastered', () => {
  it('is false with no answers', () => expect(isMastered([])).toBe(false));
  it('is true when never wrong', () => expect(isMastered([at(1, true)])).toBe(true));
  it('is false mid-ladder', () => expect(isMastered([at(1, false), at(4, true)])).toBe(false));
  it('is true after three right repeats', () =>
    expect(isMastered([at(1, false), at(4, true), at(11, true), at(25, true)])).toBe(true));
});
