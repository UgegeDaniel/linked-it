import { DEFAULT_PASS_MARK, examSubject, rate, type Rating } from '@linkedit/core';
import type { Answer, Question, Quiz, Store } from '@linkedit/store';
import { z } from 'zod';
import { isFinal, learnerSettings, percentOf } from './quiz-service.js';

// Pass marks (the admin's default, a student's mark for all subjects, or for one subject) and a
// student's results by subject and topic against them. Students only; tutors and admins set the marks.

const PASS_MARK_KEY = 'PassMark';
const DAY_MS = 86_400_000;
const RATING_WINDOW_DAYS = 30;
const COUNTED: Quiz['kind'][] = ['daily', 'extra'];

export type ResultsRange = '30d' | 'all';

/** The admin's default pass mark, 50 unless changed. */
export function defaultPassMark(store: Store): number {
  const n = Number(store.config.rows.find((r) => r.key === PASS_MARK_KEY)?.value);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : DEFAULT_PASS_MARK;
}

export function setDefaultPassMark(store: Store, n: number) {
  const row = store.config.rows.find((r) => r.key === PASS_MARK_KEY);
  if (row) {
    row.value = String(n);
    store.config.save(row);
  } else store.config.insert({ key: PASS_MARK_KEY, value: String(n) });
}

/** The mark that applies: the student's for this subject, else theirs for all subjects, else the default. */
export function passMarkOf(store: Store, studentId: string, subjectId?: string): number {
  const own = (id: string) => store.passMarks.rows.find((m) => m.studentId === studentId && m.subjectId === id)?.passMark;
  return (subjectId !== undefined ? own(subjectId) : undefined) ?? own('') ?? defaultPassMark(store);
}

const subjectName = (store: Store, id: string) => examSubject(id)?.name ?? store.subject(id)?.name ?? id;

/** A subject a pass mark may be set for: one in the bank or in the exam list. */
export function isKnownSubject(store: Store, id: string): boolean {
  return Boolean(examSubject(id) || store.subject(id));
}

/** The marks set for a student, for the editor: their subjects, plus any other subject with a mark. */
export function passMarks(store: Store, studentId: string) {
  const own = store.passMarks.rows.filter((m) => m.studentId === studentId);
  const ids = [...learnerSettings(store, studentId).subjects.map((s) => s.id)];
  for (const m of own) if (m.subjectId && !ids.includes(m.subjectId)) ids.push(m.subjectId);
  return {
    default: defaultPassMark(store),
    all: own.find((m) => m.subjectId === '')?.passMark ?? null,
    subjects: ids.map((id) => ({ id, name: subjectName(store, id), passMark: own.find((m) => m.subjectId === id)?.passMark ?? null })),
  };
}

export interface PassMarksChange {
  /** For all subjects; null removes it. Left out: unchanged. */
  all?: number | null;
  /** By subject ID; null removes that subject's mark. */
  subjects?: Record<string, number | null>;
}

const mark = z.number().int().min(1).max(100);

/** The body of a pass-marks change, for the tutor's and the admin's routes. */
export const passMarksBody = z.object({ all: mark.nullable().optional(), subjects: z.record(z.string().min(1).max(80), mark.nullable()).optional() }).strict();

/** Subject IDs in a change that are neither in the bank nor in the exam list. */
export function unknownSubjects(store: Store, change: PassMarksChange): string[] {
  return Object.keys(change.subjects ?? {}).filter((id) => !isKnownSubject(store, id));
}

export function setPassMarks(store: Store, studentId: string, change: PassMarksChange, by: string, now: Date) {
  const apply = (subjectId: string, mark: number | null) => {
    const row = store.passMarks.rows.find((m) => m.studentId === studentId && m.subjectId === subjectId);
    if (mark === null) store.passMarks.remove((m) => m.studentId === studentId && m.subjectId === subjectId);
    else if (row) {
      Object.assign(row, { passMark: mark, setBy: by, setAt: now });
      store.passMarks.save(row);
    } else store.passMarks.insert({ studentId, subjectId, passMark: mark, setBy: by, setAt: now });
  };
  if (change.all !== undefined) apply('', change.all);
  for (const [id, mark] of Object.entries(change.subjects ?? {})) apply(id, mark);
}

interface Counted {
  answer: Answer;
  question: Question;
  quiz: Quiz;
}

/** Each student's counted answers (finished daily and extra tests in the range), in one pass over the answers. */
function collect(store: Store, studentIds: Set<string>, now: Date, range: ResultsRange): Map<string, Counted[]> {
  const since = range === '30d' ? now.getTime() - RATING_WINDOW_DAYS * DAY_MS : -Infinity;
  const quizzes = new Map<string, Quiz>();
  for (const q of store.quizzes.rows) {
    if (studentIds.has(q.userId) && COUNTED.includes(q.kind) && isFinal(q, now) && q.submittedAt!.getTime() >= since) quizzes.set(q.id, q);
  }
  const out = new Map<string, Counted[]>([...studentIds].map((id) => [id, []]));
  for (const answer of store.answers.rows) {
    const quiz = quizzes.get(answer.quizId);
    if (!quiz || answer.correct === null) continue;
    const question = store.question(answer.questionId);
    // A question taken out of the bank since has no subject or topic to count it under.
    if (!question) continue;
    out.get(quiz.userId)!.push({ answer, question, quiz });
  }
  return out;
}

const percent = (right: number, total: number) => (total ? Math.round((100 * right) / total) : null);

function overallOf(store: Store, studentId: string, counted: Counted[]) {
  const mark = passMarkOf(store, studentId);
  const right = counted.filter((c) => c.answer.correct).length;
  const tests = [...new Map(counted.map((c) => [c.quiz.id, c.quiz])).values()];
  const p = percent(right, counted.length);
  return {
    percent: p,
    answered: counted.length,
    rating: rate(p, mark),
    testsPassed: tests.filter((q) => percentOf(q) >= mark).length,
    testsTaken: tests.length,
  };
}

/** A student's results overall and by subject and topic, weakest first, against their pass marks. */
export function studentResults(store: Store, studentId: string, now: Date, range: ResultsRange) {
  const counted = collect(store, new Set([studentId]), now, range).get(studentId)!;
  const subjects = new Map<string, { right: number; total: number; topics: Map<string, { name: string; right: number; total: number }> }>();
  for (const { answer, question } of counted) {
    const s = subjects.get(question.subjectId) ?? { right: 0, total: 0, topics: new Map() };
    const t = s.topics.get(question.topicId) ?? { name: question.topicName, right: 0, total: 0 };
    s.total += 1;
    t.total += 1;
    if (answer.correct) {
      s.right += 1;
      t.right += 1;
    }
    s.topics.set(question.topicId, t);
    subjects.set(question.subjectId, s);
  }
  const weakestFirst = <T extends { percent: number | null; answered: number }>(a: T, b: T) => (a.percent ?? 0) - (b.percent ?? 0) || b.answered - a.answered;
  return {
    passMark: passMarkOf(store, studentId),
    overall: overallOf(store, studentId, counted),
    subjects: [...subjects.entries()]
      .map(([id, s]) => {
        const mark = passMarkOf(store, studentId, id);
        const p = percent(s.right, s.total);
        return {
          id,
          name: subjectName(store, id),
          passMark: mark,
          percent: p,
          answered: s.total,
          rating: rate(p, mark),
          topics: [...s.topics.values()]
            .map((t) => ({ name: t.name, percent: percent(t.right, t.total), answered: t.total }))
            .sort(weakestFirst)
            .map((t) => ({ ...t, passed: (t.percent ?? 0) >= mark })),
        };
      })
      .sort(weakestFirst),
  };
}

/** Each student's overall rating over the last 30 days, for lists: one pass however many students. */
export function ratingsOf(store: Store, studentIds: string[], now: Date): Map<string, Rating | null> {
  const counted = collect(store, new Set(studentIds), now, '30d');
  return new Map(studentIds.map((id) => [id, overallOf(store, id, counted.get(id)!).rating]));
}
