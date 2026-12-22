import {
  addDays,
  DEADLINE_GRACE_SECONDS,
  focusTopics,
  isPastDeadline,
  localDateKey,
  pickQuizQuestions,
  quizSeconds,
  scoreQuiz,
  splitWeighted,
  streakDays,
  isTestDay,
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

export const DEFAULT_TZ = 'Africa/Lagos';

/**
 * A student's answers made with no signal are sent when the device is back online, stamped with when
 * they were chosen. If the server closed the test at its deadline meanwhile, they still count: once,
 * only those chosen before the deadline, and only if they arrive within this long after it. Until then
 * the test's score stays hidden, so it can't be used to try answers out.
 */
export const OFFLINE_GRACE_MS = 60 * 60 * 1000;

/** The kinds of quiz whose answers count towards repeats and topic scores: adults' daily quizzes. */
const ADULT_LOG: Quiz['kind'][] = ['daily'];

export function learnerSettings(store: Store, userId: string) {
  const settings = store.settings.rows.find((s) => s.userId === userId) ?? null;
  const subjects = store.content.subjects.filter((s) => settings?.subjectIds.includes(s.id));
  return { settings, subjects };
}

export function todayKey(store: Store, userId: string, now: Date) {
  return localDateKey(now, learnerSettings(store, userId).settings?.timeZone ?? DEFAULT_TZ);
}

export function itemsOf(store: Store, quizId: string): Answer[] {
  return store.answers.rows.filter((a) => a.quizId === quizId).sort((a, b) => a.position - b.position);
}

/**
 * This learner's marked answers in final quizzes of these kinds: the log behind repeats and accuracy.
 * A test still waiting for offline answers stays out, or what it was marked would show through.
 */
export function answerLog(store: Store, userId: string, kinds: Quiz['kind'][] = ADULT_LOG) {
  const now = new Date();
  const done = new Map(store.quizzes.rows.filter((q) => q.userId === userId && kinds.includes(q.kind) && isFinal(q, now)).map((q) => [q.id, q]));
  return store.answers.rows
    .filter((a) => a.userId === userId && done.has(a.quizId))
    .map((a) => ({ answer: a, quiz: done.get(a.quizId)!, question: store.question(a.questionId) }));
}

/** Each question's answers in the log, for repeats. */
export function logsByQuestion(store: Store, userId: string, kinds: Quiz['kind'][] = ADULT_LOG) {
  const logs = new Map<string, AnswerRecord[]>();
  for (const { answer, quiz } of answerLog(store, userId, kinds)) {
    const list = logs.get(answer.questionId) ?? [];
    list.push({ questionId: answer.questionId, correct: answer.correct === true, answeredAt: quiz.submittedAt! });
    logs.set(answer.questionId, list);
  }
  return logs;
}

export function ownQuiz(store: Store, userId: string, quizId: string): Quiz {
  const quiz = store.quizzes.rows.find((q) => q.id === quizId && q.userId === userId);
  if (!quiz) throw new QuizError('not_found', 404);
  return quiz;
}

/** Marks every answer against the answer key kept with it. */
function mark(store: Store, quiz: Quiz) {
  let correct = 0;
  for (const a of itemsOf(store, quiz.id)) {
    // Marked against the key recorded when the quiz was made, so a later edit to the Repo tab can't change it.
    a.answerKey ??= store.question(a.questionId)?.answerKey ?? null;
    a.correct = a.chosenKey !== null && a.chosenKey === a.answerKey;
    if (a.correct) correct += 1;
    store.answers.save(a);
  }
  quiz.correct = correct;
}

/** The last moment answers count: the timer plus a little grace for network lag. */
function deadlineOf(quiz: Quiz): number {
  return quiz.startedAt!.getTime() + (quiz.durationSeconds + DEADLINE_GRACE_SECONDS) * 1000;
}

/** Only students' tests take answers made offline; an adult's quiz closes for good at its deadline. */
function takesOfflineAnswers(store: Store, quiz: Quiz) {
  return store.users.rows.find((u) => u.id === quiz.userId)?.ageBand === 'student';
}

/** Whether the quiz takes no more answers, so its score can be shown. */
export function isFinal(quiz: Quiz, now: Date = new Date()) {
  return quiz.submittedAt !== null && (quiz.finalAt !== null || now.getTime() > deadlineOf(quiz) + OFFLINE_GRACE_MS);
}

/**
 * Marks the quiz and closes it. `final` when the learner submitted it; a quiz the server closes at its
 * deadline stays open to a student's offline answers for a while.
 */
function grade(store: Store, quiz: Quiz, now: Date, final: boolean) {
  if (quiz.submittedAt) return;
  mark(store, quiz);
  quiz.submittedAt = now;
  if (final || !takesOfflineAnswers(store, quiz)) quiz.finalAt = now;
  store.quizzes.save(quiz);
}

function makeFinal(store: Store, quiz: Quiz, now: Date) {
  if (quiz.finalAt) return;
  quiz.finalAt = now;
  store.quizzes.save(quiz);
}

function expired(quiz: Quiz, now: Date) {
  return quiz.startedAt !== null && quiz.submittedAt === null && isPastDeadline(quiz.startedAt, quiz.durationSeconds, now);
}

/** Submits every quiz of this learner that was started and left past its time, on any day. */
export function finalizeAbandoned(store: Store, userId: string, now: Date) {
  for (const quiz of store.quizzes.rows) if (quiz.userId === userId && expired(quiz, now)) grade(store, quiz, now, false);
}

function status(q: Quiz) {
  return q.submittedAt ? 'done' : q.startedAt ? 'in_progress' : 'ready';
}

export function percentOf(quiz: Quiz) {
  return Math.round(((quiz.correct ?? 0) / Math.max(quiz.total, 1)) * 100);
}

export type QuizSummary = ReturnType<typeof quizSummary>;

export function quizSummary(store: Store, quiz: Quiz) {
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
    forDate: quiz.forDate,
    status: status(quiz),
    total: quiz.total,
    durationSeconds: quiz.durationSeconds,
    // Hidden until final: see OFFLINE_GRACE_MS.
    percent: isFinal(quiz) ? percentOf(quiz) : null,
    split: [...split.values()],
    notes: [...notes.values()],
  };
}

export function createQuiz(store: Store, userId: string, kind: Quiz['kind'], forDate: string, questionIds: string[], now: Date): Quiz {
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
    finalAt: null,
  };
  store.quizzes.insert(quiz);
  store.answers.insertMany(
    questionIds.map((questionId, i) => ({ quizId: quiz.id, userId, position: i + 1, questionId, chosenKey: null, answerKey: store.question(questionId)?.answerKey ?? null, correct: null, answeredAt: null })),
  );
  return quiz;
}

/** The bank's questions in these subjects, shuffled so learners don't all see the bank in sheet order. */
export function shuffledQuestions(store: Store, subjectIds: string[]) {
  return store.content.questions
    .filter((q) => subjectIds.includes(q.subjectId))
    .map((q) => ({ q, r: Math.random() }))
    .sort((a, b) => a.r - b.r)
    .map(({ q }) => q);
}

/**
 * The daily quiz for a day (today unless `forDate` is given), created on first request. `logKinds`
 * says which quizzes' answers decide repeats: adults' daily quizzes, or students' daily and extra tests.
 */
export function getOrCreateDaily(store: Store, userId: string, now: Date, { forDate, logKinds = ADULT_LOG }: { forDate?: string; logKinds?: Quiz['kind'][] } = {}) {
  const { settings, subjects } = learnerSettings(store, userId);
  const timeZone = settings?.timeZone ?? DEFAULT_TZ;
  const day = forDate ?? localDateKey(now, timeZone);
  finalizeAbandoned(store, userId, now);

  let quiz = store.quizzes.rows.find((q) => q.userId === userId && q.kind === 'daily' && q.forDate === day);
  if (!quiz) {
    const subjectIds = subjects.map((s) => s.id);
    const split = splitWeighted(settings?.questionsPerDay ?? 10, subjectIds, settings?.focusSubjectIds ?? []);
    const logs = logsByQuestion(store, userId, logKinds);
    const candidates: Candidate[] = shuffledQuestions(store, subjectIds).map((q) => ({ id: q.id, subjectId: q.subjectId, log: logs.get(q.id) ?? [] }));
    quiz = createQuiz(store, userId, 'daily', day, pickQuizQuestions(split, candidates, now, (d) => localDateKey(d, timeZone)), now);
  }
  return quizSummary(store, quiz);
}

export function getQuiz(store: Store, userId: string, quizId: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now, false);
  return quizSummary(store, quiz);
}

/**
 * Starts the quiz (or carries on with it). `lateOk` says whether a daily quiz from an earlier day may
 * still be taken: for a student's overdue test it may; for an adult a missed day stays missed.
 */
export function startQuiz(store: Store, userId: string, quizId: string, now: Date, lateOk: (quiz: Quiz) => boolean = () => false) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now, false);
  if (quiz.submittedAt) throw new QuizError('already_submitted', 409);
  // A daily quiz belongs to its day: one left untaken can't be done later to fill a missed day.
  if (!quiz.startedAt && quiz.kind === 'daily' && quiz.forDate !== todayKey(store, userId, now) && !lateOk(quiz)) throw new QuizError('expired', 409);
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
      source: q?.source ?? '',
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
    grade(store, quiz, now, false);
    throw new QuizError('time_up', 409);
  }
  const item = store.answers.rows.find((a) => a.quizId === quiz.id && a.position === position);
  if (!item) throw new QuizError('not_found', 404);
  item.chosenKey = key;
  item.answeredAt = now;
  store.answers.save(item);
}

export interface SentAnswer {
  position: number;
  key: string;
  /** When it was chosen, by the server's clock as the device last knew it. Sent with answers made offline. */
  at?: Date;
}

/**
 * Submits the quiz, first saving the answers sent with it. Sent in time, they all count and the quiz
 * is final. Sent late (a student's answers made offline, see OFFLINE_GRACE_MS), only those stamped as
 * chosen before the deadline count, once: the quiz is then marked again and final. Anything sent to a
 * final quiz is ignored.
 */
export function submitQuiz(store: Store, userId: string, quizId: string, answers: SentAnswer[], now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (!quiz.startedAt) throw new QuizError('not_started', 409);
  if (quiz.finalAt) return;
  const startedAt = quiz.startedAt.getTime();
  const deadline = deadlineOf(quiz);
  const itemAt = (position: number) => store.answers.rows.find((x) => x.quizId === quiz.id && x.position === position);

  if (!quiz.submittedAt && now.getTime() <= deadline) {
    for (const a of answers) {
      const item = itemAt(a.position);
      if (!item) continue;
      item.chosenKey = a.key;
      item.answeredAt = now;
      store.answers.save(item);
    }
    grade(store, quiz, now, true);
    return;
  }

  if (takesOfflineAnswers(store, quiz) && now.getTime() <= deadline + OFFLINE_GRACE_MS) {
    for (const a of answers) {
      if (!a.at || a.at.getTime() < startedAt || a.at.getTime() > deadline) continue;
      const item = itemAt(a.position);
      // An answer saved with signal, chosen later than this one, stands.
      if (!item || (item.answeredAt && item.chosenKey !== null && item.answeredAt.getTime() > a.at.getTime())) continue;
      item.chosenKey = a.key;
      item.answeredAt = a.at;
      store.answers.save(item);
    }
  }
  if (!quiz.submittedAt) grade(store, quiz, now, true);
  else {
    mark(store, quiz);
    makeFinal(store, quiz, now);
  }
}

export function quizResults(store: Store, userId: string, quizId: string, now: Date) {
  const quiz = ownQuiz(store, userId, quizId);
  if (expired(quiz, now)) grade(store, quiz, now, false);
  if (!quiz.submittedAt) throw new QuizError('not_started', 409);
  // The right answers are shown from here on, so answers made offline can't arrive any more.
  makeFinal(store, quiz, now);
  const items = itemsOf(store, quiz.id).map((a) => {
    const q = store.question(a.questionId);
    const subject = q && store.subject(q.subjectId);
    const textOf = (key: string | null) => q?.options.find((o) => o.key === key)?.text ?? null;
    const answerKey = a.answerKey ?? q?.answerKey ?? '';
    return {
      subjectId: subject?.id ?? 'removed',
      shortName: subject?.shortName ?? 'Removed',
      topicName: q?.topicName ?? '',
      correct: a.correct,
      review: {
        position: a.position,
        shortName: subject?.shortName ?? 'Removed',
        topicName: q?.topicName ?? '',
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

  // Topics with at least two questions in this quiz and a mistake, weakest first.
  const topics = new Map<string, { shortName: string; topicName: string; correct: number; total: number }>();
  for (const i of items) {
    if (!i.topicName) continue;
    const key = `${i.subjectId}/${i.topicName}`;
    const t = topics.get(key) ?? { shortName: i.shortName, topicName: i.topicName, correct: 0, total: 0 };
    t.total += 1;
    if (i.correct) t.correct += 1;
    topics.set(key, t);
  }
  const practiseNext = [...topics.values()]
    .filter((t) => t.total >= 2 && t.correct < t.total)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)
    .slice(0, 2);

  // The average of the daily quizzes in the 7 days before this one's day, to compare with.
  let lastWeekPercent: number | null = null;
  if (quiz.kind === 'daily') {
    const from = addDays(quiz.forDate, -7);
    const before = store.quizzes.rows.filter((q) => q.userId === userId && q.kind === 'daily' && isFinal(q) && q.forDate >= from && q.forDate < quiz.forDate);
    if (before.length) lastWeekPercent = Math.round(before.reduce((sum, q) => sum + percentOf(q), 0) / before.length);
  }
  const timeZone = learnerSettings(store, userId).settings?.timeZone ?? DEFAULT_TZ;

  return {
    id: quiz.id,
    kind: quiz.kind,
    forDate: quiz.forDate,
    /** A daily quiz taken after its day: a student's overdue test. */
    late: quiz.kind === 'daily' && localDateKey(quiz.startedAt!, timeZone) > quiz.forDate,
    correct: score.correct,
    total: score.total,
    percent: score.percent,
    secondsTaken,
    durationSeconds: quiz.durationSeconds,
    lastWeekPercent,
    practiseNext,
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
    // Rest days (from chosen test days) neither break the streak nor add to it.
    streak: streakDays(
      daily.map((q) => q.forDate),
      today,
      (day) => isTestDay(day, learnerSettings(store, userId).settings?.testDays ?? 'every'),
    ),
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
