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
