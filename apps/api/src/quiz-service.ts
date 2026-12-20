import {
  focusTopics,
  isPastDeadline,
  localDateKey,
  pickQuizQuestions,
  quizSeconds,
  scoreQuiz,
  splitEvenly,
  streakDays,
  type AnswerRecord,
  type Candidate,
} from '@linkedit/core';
import type { Answer, Quiz, Store } from '@linkedit/store';

// Every function here reads and changes the in-memory store without awaiting in between, so a
// check and the change it guards happen together: an answer can never land after marking.

export class QuizError extends Error {
  constructor(
    readonly code: 'not_found' | 'already_submitted' | 'not_started' | 'time_up' | 'no_questions' | 'nothing_missed' | 'expired',
    readonly status: number,
  ) {
    super(code);
  }
}

const DEFAULT_TZ = 'Africa/Lagos';

export function learnerSettings(store: Store, userId: string) {
  const settings = store.settings.rows.find((s) => s.userId === userId) ?? null;
  const subjects = store.content.subjects.filter((s) => settings?.subjectIds.includes(s.id));
  return { settings, subjects };
}

export function todayKey(store: Store, userId: string, now: Date) {
  return localDateKey(now, learnerSettings(store, userId).settings?.timeZone ?? DEFAULT_TZ);
}

function itemsOf(store: Store, quizId: string): Answer[] {
  return store.answers.rows.filter((a) => a.quizId === quizId).sort((a, b) => a.position - b.position);
}

/** This learner's marked answers in daily quizzes: the log behind repeats and accuracy. */
function answerLog(store: Store, userId: string) {
  const daily = new Map(store.quizzes.rows.filter((q) => q.userId === userId && q.kind === 'daily' && q.submittedAt).map((q) => [q.id, q]));
  return store.answers.rows
    .filter((a) => a.userId === userId && daily.has(a.quizId))
    .map((a) => ({ answer: a, quiz: daily.get(a.quizId)!, question: store.question(a.questionId) }));
}

function ownQuiz(store: Store, userId: string, quizId: string): Quiz {
  const quiz = store.quizzes.rows.find((q) => q.id === quizId && q.userId === userId);
  if (!quiz) throw new QuizError('not_found', 404);
  return quiz;
}

/** Marks every answer against the answer key (kept with the answer) and closes the quiz. */
function grade(store: Store, quiz: Quiz, now: Date) {
  if (quiz.submittedAt) return;
  let correct = 0;
  for (const a of itemsOf(store, quiz.id)) {
    // Marked against the key recorded when the quiz was made, so a later edit to the Repo tab can't change it.
    a.answerKey ??= store.question(a.questionId)?.answerKey ?? null;
    a.correct = a.chosenKey !== null && a.chosenKey === a.answerKey;
    if (a.correct) correct += 1;
    store.answers.save(a);
  }
  quiz.submittedAt = now;
  quiz.correct = correct;
  store.quizzes.save(quiz);
}

function expired(quiz: Quiz, now: Date) {
  return quiz.startedAt !== null && quiz.submittedAt === null && isPastDeadline(quiz.startedAt, quiz.durationSeconds, now);
}

/** Submits every quiz of this learner that was started and left past its time, on any day. */
function finalizeAbandoned(store: Store, userId: string, now: Date) {
  for (const quiz of store.quizzes.rows) if (quiz.userId === userId && expired(quiz, now)) grade(store, quiz, now);
}

function status(q: Quiz) {
  return q.submittedAt ? 'done' : q.startedAt ? 'in_progress' : 'ready';
}

function quizSummary(store: Store, quiz: Quiz) {
  const split = new Map<string, { subjectId: string; shortName: string; count: number }>();
  const notes = new Map<string, { subjectId: string; subjectName: string; topicName: string; notes: string }>();
  for (const a of itemsOf(store, quiz.id)) {
    const q = store.question(a.questionId);
    const subject = q && store.subject(q.subjectId);
    if (!q || !subject) continue;
    const s = split.get(subject.id) ?? { subjectId: subject.id, shortName: subject.shortName, count: 0 };
    s.count += 1;
    split.set(subject.id, s);
    if (q.note) {
      const n = notes.get(q.topicId) ?? { subjectId: subject.id, subjectName: subject.name, topicName: q.topicName, notes: '' };
      if (!n.notes.includes(q.note)) n.notes = n.notes ? `${n.notes} ${q.note}` : q.note;
      notes.set(q.topicId, n);
    }
  }
  return {
    id: quiz.id,
    kind: quiz.kind,
    status: status(quiz),
    total: quiz.total,
    durationSeconds: quiz.durationSeconds,
    percent: quiz.submittedAt ? Math.round(((quiz.correct ?? 0) / Math.max(quiz.total, 1)) * 100) : null,
    split: [...split.values()],
    notes: [...notes.values()],
  };
}

function createQuiz(store: Store, userId: string, kind: Quiz['kind'], forDate: string, questionIds: string[], now: Date): Quiz {
  if (questionIds.length === 0) throw new QuizError('no_questions', 409);
  const quiz: Quiz = {
    id: store.newId(),
    userId,
    kind,
    forDate,
    total: questionIds.length,
    durationSeconds: quizSeconds(questionIds.length),
    createdAt: now,
    startedAt: null,
    submittedAt: null,
    correct: null,
  };
  store.quizzes.insert(quiz);
  store.answers.insertMany(
    questionIds.map((questionId, i) => ({ quizId: quiz.id, userId, position: i + 1, questionId, chosenKey: null, answerKey: store.question(questionId)?.answerKey ?? null, correct: null, answeredAt: null })),
  );
  return quiz;
}

/** Today's daily quiz, created on first request. */
export function getOrCreateDaily(store: Store, userId: string, now: Date) {
  const { settings, subjects } = learnerSettings(store, userId);
  const timeZone = settings?.timeZone ?? DEFAULT_TZ;
  const today = localDateKey(now, timeZone);
  finalizeAbandoned(store, userId, now);

  let quiz = store.quizzes.rows.find((q) => q.userId === userId && q.kind === 'daily' && q.forDate === today);
  if (!quiz) {
    const subjectIds = subjects.map((s) => s.id);
    const split = splitEvenly(settings?.questionsPerDay ?? 10, subjectIds);
    const logs = new Map<string, AnswerRecord[]>();
    for (const { answer, quiz: q } of answerLog(store, userId)) {
      const list = logs.get(answer.questionId) ?? [];
      list.push({ questionId: answer.questionId, correct: answer.correct === true, answeredAt: q.submittedAt! });
      logs.set(answer.questionId, list);
    }
    // Shuffle so learners don't all see the bank in sheet order.
    const pool = store.content.questions
      .filter((q) => subjectIds.includes(q.subjectId))
      .map((q) => ({ q, r: Math.random() }))
      .sort((a, b) => a.r - b.r);
    const candidates: Candidate[] = pool.map(({ q }) => ({ id: q.id, subjectId: q.subjectId, log: logs.get(q.id) ?? [] }));
    quiz = createQuiz(store, userId, 'daily', today, pickQuizQuestions(split, candidates, now, (d) => localDateKey(d, timeZone)), now);
  }
  return quizSummary(store, quiz);
}

export function getQuiz(store: Store, userId: string, quizId: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now);
  return quizSummary(store, quiz);
}

export function startQuiz(store: Store, userId: string, quizId: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now);
  if (quiz.submittedAt) throw new QuizError('already_submitted', 409);
  // A daily quiz belongs to its day: one left untaken can't be done later to fill a missed day.
  if (!quiz.startedAt && quiz.kind === 'daily' && quiz.forDate !== todayKey(store, userId, now)) throw new QuizError('expired', 409);
  if (!quiz.startedAt) {
    quiz.startedAt = now;
    store.quizzes.save(quiz);
  }
  const questions = itemsOf(store, quiz.id).map((a) => {
    const q = store.question(a.questionId);
    return {
      position: a.position,
      chosenKey: a.chosenKey,
      subjectName: (q && store.subject(q.subjectId)?.name) ?? '',
      topicName: q?.topicName ?? '',
      prompt: q?.prompt ?? 'This question has been removed from the bank.',
      options: q?.options ?? [],
    };
  });
  return { id: quiz.id, startedAt: quiz.startedAt!.toISOString(), durationSeconds: quiz.durationSeconds, serverNow: now.toISOString(), questions };
}

export function saveAnswer(store: Store, userId: string, quizId: string, position: number, key: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (quiz.submittedAt) throw new QuizError('already_submitted', 409);
  if (!quiz.startedAt) throw new QuizError('not_started', 409);
  if (isPastDeadline(quiz.startedAt, quiz.durationSeconds, now)) {
    grade(store, quiz, now);
    throw new QuizError('time_up', 409);
  }
  const item = store.answers.rows.find((a) => a.quizId === quiz.id && a.position === position);
  if (!item) throw new QuizError('not_found', 404);
  item.chosenKey = key;
  item.answeredAt = now;
  store.answers.save(item);
}

/** Submits the quiz, first saving any last answers sent with it (those after the deadline are ignored). */
export function submitQuiz(store: Store, userId: string, quizId: string, answers: { position: number; key: string }[], now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (quiz.submittedAt) return;
  if (!quiz.startedAt) throw new QuizError('not_started', 409);
  if (!isPastDeadline(quiz.startedAt, quiz.durationSeconds, now)) {
    for (const a of answers) {
      const item = store.answers.rows.find((x) => x.quizId === quiz.id && x.position === a.position);
      if (!item) continue;
      item.chosenKey = a.key;
      item.answeredAt = now;
      store.answers.save(item);
    }
  }
  grade(store, quiz, now);
}

export function quizResults(store: Store, userId: string, quizId: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now);
  if (!quiz.submittedAt) throw new QuizError('not_started', 409);
  const items = itemsOf(store, quiz.id).map((a) => {
    const q = store.question(a.questionId);
    const subject = q && store.subject(q.subjectId);
    const textOf = (key: string | null) => q?.options.find((o) => o.key === key)?.text ?? null;
    const answerKey = a.answerKey ?? q?.answerKey ?? '';
    return {
      subjectId: subject?.id ?? 'removed',
      shortName: subject?.shortName ?? 'Removed',
      correct: a.correct,
      review: {
        position: a.position,
        shortName: subject?.shortName ?? 'Removed',
        prompt: q?.prompt ?? 'This question has been removed from the bank.',
        correct: a.correct === true,
        chosenKey: a.chosenKey,
        chosenText: textOf(a.chosenKey),
        answerKey,
        answerText: textOf(answerKey) ?? answerKey,
        explanation: q?.explanation ?? '',
      },
    };
  });
  const score = scoreQuiz(items);
  const shortName = new Map(items.map((i) => [i.subjectId, i.shortName]));
  const secondsTaken = Math.min(quiz.durationSeconds, Math.round((quiz.submittedAt.getTime() - quiz.startedAt!.getTime()) / 1000));
  return {
    id: quiz.id,
    kind: quiz.kind,
    correct: score.correct,
    total: score.total,
    percent: score.percent,
    secondsTaken,
    durationSeconds: quiz.durationSeconds,
    bySubject: score.bySubject.map((s) => ({ ...s, shortName: shortName.get(s.subjectId)! })),
    review: items.map((i) => i.review),
  };
}

/** A practice round of the questions missed in a finished quiz. It does not count towards the streak or repeats. */
export function createPractice(store: Store, userId: string, fromQuizId: string, now: Date) {
  const from = ownQuiz(store, userId, fromQuizId);
  if (!from.submittedAt) throw new QuizError('not_started', 409);
  const missed = itemsOf(store, from.id).filter((a) => a.correct === false && store.question(a.questionId));
  if (missed.length === 0) throw new QuizError('nothing_missed', 409);
  const quiz = createQuiz(store, userId, 'practice', todayKey(store, userId, now), missed.map((m) => m.questionId), now);
  return quizSummary(store, quiz);
}

export function progress(store: Store, userId: string, now: Date) {
  finalizeAbandoned(store, userId, now);
  const today = todayKey(store, userId, now);
  const daily = store.quizzes.rows
    .filter((q) => q.userId === userId && q.kind === 'daily' && q.submittedAt)
    .sort((a, b) => b.forDate.localeCompare(a.forDate));
  const log = answerLog(store, userId);
  const right = log.filter((l) => l.answer.correct === true).length;
  const last10 = daily.slice(0, 10).reverse();
  const { subjects } = learnerSettings(store, userId);
  return {
    streak: streakDays(daily.map((q) => q.forDate), today),
    accuracy: log.length ? Math.round((right / log.length) * 100) : null,
    quizzesDone: daily.length,
    projectsHandedIn: store.projects.rows.filter((p) => p.userId === userId && p.handedInAt).length,
    subjects: subjects.map((s) => ({ id: s.id, shortName: s.shortName })),
    trend: last10.map((q) => {
      const bySubject: Record<string, { right: number; total: number }> = {};
      for (const a of itemsOf(store, q.id)) {
        const sid = store.question(a.questionId)?.subjectId;
        if (!sid) continue;
        bySubject[sid] ??= { right: 0, total: 0 };
        bySubject[sid].total += 1;
        if (a.correct) bySubject[sid].right += 1;
      }
      return {
        date: q.forDate,
        percent: Math.round(((q.correct ?? 0) / Math.max(q.total, 1)) * 100),
        bySubject: Object.fromEntries(Object.entries(bySubject).map(([k, v]) => [k, Math.round((v.right / v.total) * 100)])),
      };
    }),
    focus: focusTopics(
      log.filter((l) => l.question).map((l) => ({ topicId: l.question!.topicId, topicName: l.question!.topicName, correct: l.answer.correct === true })),
    ),
  };
}
