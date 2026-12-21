import { nextDueDate, type AnswerRecord } from './repeats.js';

export const SECONDS_PER_QUESTION = 60;
/** Answers that arrive a little after the timer ends (network lag) still count. */
export const DEADLINE_GRACE_SECONDS = 10;

export interface SubjectShare {
  subjectId: string;
  count: number;
}

/** Shares `total` questions evenly across subjects; the first subjects take any remainder. */
export function splitEvenly(total: number, subjectIds: readonly string[]): SubjectShare[] {
  if (subjectIds.length === 0) return [];
  const base = Math.floor(total / subjectIds.length);
  const extra = total % subjectIds.length;
  return subjectIds.map((subjectId, i) => ({ subjectId, count: base + (i < extra ? 1 : 0) }));
}

/**
 * Shares `total` questions across subjects, giving those in `focusIds` (more practice) twice the share
 * of the others. Rounds by largest remainder, so the counts always add up to `total`; ties go to the
 * earlier subject. With no focus it is the same as `splitEvenly`.
 */
export function splitWeighted(total: number, subjectIds: readonly string[], focusIds: readonly string[] = []): SubjectShare[] {
  if (subjectIds.length === 0) return [];
  const weights = subjectIds.map((id) => (focusIds.includes(id) ? 2 : 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (total * w) / sum);
  const counts = exact.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, rest: x - Math.floor(x) })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of order) {
    if (left-- <= 0) break;
    counts[i]! += 1;
  }
  return subjectIds.map((subjectId, i) => ({ subjectId, count: counts[i]! }));
}

export function quizSeconds(questionCount: number): number {
  return questionCount * SECONDS_PER_QUESTION;
}

export interface Candidate {
  id: string;
  subjectId: string;
  /** This learner's earlier answers to the question. */
  log: readonly AnswerRecord[];
}

/** 0: a missed question now due, 1: never seen, 2: seen before. Lower comes first. */
function rank(c: Candidate, now: Date, dayOf?: (d: Date) => string): [number, number] {
  if (c.log.length === 0) return [1, 0];
  const due = nextDueDate(c.log);
  const isDue = (d: Date) => (dayOf ? dayOf(d) <= dayOf(now) : d.getTime() <= now.getTime());
  if (due && isDue(due)) return [0, due.getTime()];
  if (due) return [3, due.getTime()]; // missed, waiting for its repeat date
  const last = Math.max(...c.log.map((a) => a.answeredAt.getTime()));
  return [2, last];
}

/**
 * Picks question ids for a quiz: per subject, missed questions that are due, then unseen ones,
 * then the longest-unseen. A missed question is never shown before its repeat date.
 * A subject short of questions is topped up from the others. Order follows the split.
 * Pass `dayOf` (date to the learner's 'YYYY-MM-DD') to treat a question due any time today as due now.
 */
export function pickQuizQuestions(
  split: readonly SubjectShare[],
  candidates: readonly Candidate[],
  now: Date,
  dayOf?: (d: Date) => string,
): string[] {
  const ranked = candidates
    .map((c, i) => ({ c, r: rank(c, now, dayOf), i }))
    .filter((x) => x.r[0] !== 3)
    .sort((x, y) => x.r[0] - y.r[0] || x.r[1] - y.r[1] || x.i - y.i);

  const taken = new Set<string>();
  const bySubject = new Map<string, string[]>();
  let shortfall = 0;
  for (const share of split) {
    const ids = ranked.filter((x) => x.c.subjectId === share.subjectId).slice(0, share.count).map((x) => x.c.id);
    ids.forEach((id) => taken.add(id));
    bySubject.set(share.subjectId, ids);
    shortfall += share.count - ids.length;
  }

  const subjects = new Set(split.map((s) => s.subjectId));
  for (const x of ranked) {
    if (shortfall === 0) break;
    if (taken.has(x.c.id) || !subjects.has(x.c.subjectId)) continue;
    taken.add(x.c.id);
    bySubject.get(x.c.subjectId)!.push(x.c.id);
    shortfall -= 1;
  }

  return split.flatMap((s) => bySubject.get(s.subjectId)!);
}

/** Where an extra test's questions come from (S12). */
export const EXTRA_SOURCES = ['weak', 'new', 'missed', 'mixed'] as const;
export type ExtraSource = (typeof EXTRA_SOURCES)[number];

export interface TopicCandidate extends Candidate {
  topicId: string;
}

function lastAnswerWrong(c: Candidate): boolean {
  if (c.log.length === 0) return false;
  const last = c.log.reduce((a, b) => (b.answeredAt.getTime() > a.answeredAt.getTime() ? b : a));
  return !last.correct;
}

/**
 * Picks an extra test's questions, `count` per subject (no topping up: the student chose the mix).
 * weak: questions from the topics with the lowest share right, ones last answered right at the end;
 * new: never seen; missed: last answered wrong; mixed: as a daily quiz. Candidates come shuffled.
 */
export function pickExtraQuestions(
  split: readonly SubjectShare[],
  candidates: readonly TopicCandidate[],
  from: ExtraSource,
  now: Date,
  dayOf?: (d: Date) => string,
): string[] {
  if (from === 'mixed') {
    const ids = new Set(pickQuizQuestions(split, candidates, now, dayOf));
    // pickQuizQuestions tops up short subjects from others; an extra test keeps to the chosen counts.
    return split.flatMap((s) => candidates.filter((c) => c.subjectId === s.subjectId && ids.has(c.id)).slice(0, s.count).map((c) => c.id));
  }
  let pool: readonly TopicCandidate[];
  if (from === 'new') pool = candidates.filter((c) => c.log.length === 0);
  else if (from === 'missed') pool = candidates.filter(lastAnswerWrong);
  else {
    const topics = new Map<string, { right: number; total: number }>();
    for (const c of candidates) {
      for (const a of c.log) {
        const t = topics.get(c.topicId) ?? { right: 0, total: 0 };
        t.total += 1;
        if (a.correct) t.right += 1;
        topics.set(c.topicId, t);
      }
    }
    // Topics not tried yet score 1, after every topic with a mistake.
    const share = (c: TopicCandidate) => {
      const t = topics.get(c.topicId);
      return t ? t.right / t.total : 1;
    };
    pool = candidates
      .map((c, i) => ({ c, i, s: share(c), knownRight: c.log.length > 0 && !lastAnswerWrong(c) }))
      .sort((a, b) => a.s - b.s || Number(a.knownRight) - Number(b.knownRight) || a.i - b.i)
      .map((x) => x.c);
  }
  return split.flatMap((s) =>
    pool
      .filter((c) => c.subjectId === s.subjectId)
      .slice(0, s.count)
      .map((c) => c.id),
  );
}

export interface ScoredItem {
  subjectId: string;
  /** null: not answered. */
  correct: boolean | null;
}

export interface QuizScore {
  correct: number;
  total: number;
  percent: number;
  bySubject: { subjectId: string; correct: number; total: number }[];
}

export function scoreQuiz(items: readonly ScoredItem[]): QuizScore {
  const bySubject = new Map<string, { subjectId: string; correct: number; total: number }>();
  let correct = 0;
  for (const item of items) {
    const s = bySubject.get(item.subjectId) ?? { subjectId: item.subjectId, correct: 0, total: 0 };
    s.total += 1;
    if (item.correct === true) {
      s.correct += 1;
      correct += 1;
    }
    bySubject.set(item.subjectId, s);
  }
  const total = items.length;
  return { correct, total, percent: total === 0 ? 0 : Math.round((correct / total) * 100), bySubject: [...bySubject.values()] };
}

export function isPastDeadline(startedAt: Date, durationSeconds: number, at: Date): boolean {
  return at.getTime() > startedAt.getTime() + (durationSeconds + DEADLINE_GRACE_SECONDS) * 1000;
}
