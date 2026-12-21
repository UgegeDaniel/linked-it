import { describe, expect, it } from 'vitest';
import { isPastDeadline, pickExtraQuestions, pickQuizQuestions, quizSeconds, scoreQuiz, splitEvenly, type Candidate, type TopicCandidate } from './quiz.js';

describe('pickExtraQuestions', () => {
  const now = new Date('2026-12-17T10:00:00Z');
  const at = new Date('2026-12-15T10:00:00Z');
  const c = (id: string, subjectId: string, topicId: string, log: boolean[] = []): TopicCandidate => ({
    id,
    subjectId,
    topicId,
    log: log.map((correct, i) => ({ questionId: id, correct, answeredAt: new Date(at.getTime() + i * 1000) })),
  });
  const pool = [
    c('m1', 'maths', 'algebra', [true]),
    c('m2', 'maths', 'algebra', [false]),
    c('m3', 'maths', 'geometry', [false]),
    c('m4', 'maths', 'geometry', [false, true]),
    c('m5', 'maths', 'algebra'),
    c('p1', 'physics', 'motion'),
  ];

  it('takes only unseen questions for new', () => {
    expect(pickExtraQuestions([{ subjectId: 'maths', count: 5 }], pool, 'new', now)).toEqual(['m5']);
  });

  it('takes questions last answered wrong for missed', () => {
    expect(pickExtraQuestions([{ subjectId: 'maths', count: 5 }], pool, 'missed', now)).toEqual(['m2', 'm3']);
  });

  it('puts the weakest topic first for weak, and questions already answered right last', () => {
    // geometry: 1 of 3 right; algebra: 1 of 2 right.
    expect(pickExtraQuestions([{ subjectId: 'maths', count: 5 }], pool, 'weak', now)).toEqual(['m3', 'm4', 'm2', 'm5', 'm1']);
  });

  it('keeps to the chosen counts per subject, without topping up from others', () => {
    const picked = pickExtraQuestions(
      [
        { subjectId: 'maths', count: 2 },
        { subjectId: 'physics', count: 5 },
      ],
      pool,
      'mixed',
      now,
    );
    expect(picked.filter((id) => id.startsWith('m'))).toHaveLength(2);
    expect(picked.filter((id) => id.startsWith('p'))).toEqual(['p1']);
  });
});

describe('splitEvenly', () => {
  it('shares questions evenly across subjects', () => {
    expect(splitEvenly(12, ['data', 'web', 'risk'])).toEqual([
      { subjectId: 'data', count: 4 },
      { subjectId: 'web', count: 4 },
      { subjectId: 'risk', count: 4 },
    ]);
  });
  it('gives the remainder to the first subjects', () => {
    expect(splitEvenly(10, ['a', 'b', 'c']).map((s) => s.count)).toEqual([4, 3, 3]);
  });
  it('returns nothing without subjects', () => {
    expect(splitEvenly(10, [])).toEqual([]);
  });
});

describe('quizSeconds', () => {
  it('allows one minute per question', () => {
    expect(quizSeconds(12)).toBe(720);
  });
});

const NOW = new Date(Date.UTC(2027, 0, 20));
const day = (n: number) => new Date(Date.UTC(2027, 0, n));
const q = (id: string, subjectId: string, log: Candidate['log'] = []): Candidate => ({ id, subjectId, log });

describe('pickQuizQuestions', () => {
  it('takes the split from each subject', () => {
    const picked = pickQuizQuestions(
      [
        { subjectId: 'a', count: 2 },
        { subjectId: 'b', count: 1 },
      ],
      [q('a1', 'a'), q('a2', 'a'), q('a3', 'a'), q('b1', 'b'), q('b2', 'b')],
      NOW,
    );
    expect(picked).toEqual(['a1', 'a2', 'b1']);
  });

  it('puts missed questions that are due first, then unseen ones', () => {
    const picked = pickQuizQuestions(
      [{ subjectId: 'a', count: 2 }],
      [
        q('seen-right', 'a', [{ questionId: 'seen-right', correct: true, answeredAt: day(1) }]),
        q('new', 'a'),
        q('due', 'a', [{ questionId: 'due', correct: false, answeredAt: day(10) }]),
      ],
      NOW,
    );
    expect(picked).toEqual(['due', 'new']);
  });

  it('does not repeat a missed question before it is due', () => {
    const picked = pickQuizQuestions(
      [{ subjectId: 'a', count: 1 }],
      [q('not-yet', 'a', [{ questionId: 'not-yet', correct: false, answeredAt: day(19) }]), q('new', 'a')],
      NOW,
    );
    expect(picked).toEqual(['new']);
  });

  it('treats a question due later today as due, when given the learner’s calendar day', () => {
    const morning = new Date(Date.UTC(2027, 0, 4, 8));
    const missedAtEight = [{ questionId: 'm', correct: false, answeredAt: new Date(Date.UTC(2027, 0, 1, 20)) }];
    const pool = [q('new', 'a'), q('m', 'a', missedAtEight)];
    expect(pickQuizQuestions([{ subjectId: 'a', count: 1 }], pool, morning)).toEqual(['new']);
    const dayOf = (d: Date) => d.toISOString().slice(0, 10);
    expect(pickQuizQuestions([{ subjectId: 'a', count: 1 }], pool, morning, dayOf)).toEqual(['m']);
  });

  it('falls back to the longest-unseen question when nothing new is left', () => {
    const picked = pickQuizQuestions(
      [{ subjectId: 'a', count: 1 }],
      [
        q('recent', 'a', [{ questionId: 'recent', correct: true, answeredAt: day(18) }]),
        q('old', 'a', [{ questionId: 'old', correct: true, answeredAt: day(2) }]),
      ],
      NOW,
    );
    expect(picked).toEqual(['old']);
  });

  it('fills a short subject from the others', () => {
    const picked = pickQuizQuestions(
      [
        { subjectId: 'a', count: 2 },
        { subjectId: 'b', count: 2 },
      ],
      [q('a1', 'a'), q('b1', 'b'), q('b2', 'b'), q('b3', 'b')],
      NOW,
    );
    expect(picked).toHaveLength(4);
    expect(picked).toEqual(['a1', 'b1', 'b2', 'b3']);
  });

  it('returns fewer when the bank runs out', () => {
    expect(pickQuizQuestions([{ subjectId: 'a', count: 5 }], [q('a1', 'a')], NOW)).toEqual(['a1']);
  });
});

describe('scoreQuiz', () => {
  it('counts right answers overall and per subject, treating blanks as wrong', () => {
    const s = scoreQuiz([
      { subjectId: 'a', correct: true },
      { subjectId: 'a', correct: false },
      { subjectId: 'b', correct: null },
      { subjectId: 'b', correct: true },
    ]);
    expect(s).toEqual({
      correct: 2,
      total: 4,
      percent: 50,
      bySubject: [
        { subjectId: 'a', correct: 1, total: 2 },
        { subjectId: 'b', correct: 1, total: 2 },
      ],
    });
  });
  it('scores an empty quiz as 0', () => {
    expect(scoreQuiz([]).percent).toBe(0);
  });
});

describe('isPastDeadline', () => {
  const start = new Date(Date.UTC(2027, 0, 1, 9, 0, 0));
  it('allows answers inside the time plus a short grace', () => {
    expect(isPastDeadline(start, 60, new Date(start.getTime() + 65_000))).toBe(false);
  });
  it('refuses answers after the grace', () => {
    expect(isPastDeadline(start, 60, new Date(start.getTime() + 71_000))).toBe(true);
  });
});
