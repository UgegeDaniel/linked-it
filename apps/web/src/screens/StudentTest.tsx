import { useCallback, useEffect, useRef, useState } from 'react';
import { SubjectResults } from '../SubjectResults';
import { api, ApiError, type ExtraSource, type Me, type Results, type SentAnswer, type StartedQuiz, type StudentHistory } from '../api';
import { promptText } from '../profile-text';
import { Link, navigate } from '../router';
import { BarRow, Failed, Icon, Loading, ScoreRing, subjectColour, TabBar, useConfirm } from '../ui';
import { SubjectBackdrop, SubjectPicture } from '../art';
import { useLoad } from '../useLoad';

// The student's daily test: Today (S6), the timed test (S7), results and review (S8),
// history (S11) and extra tests (S12).

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const minutes = (seconds: number) => Math.round(seconds / 60);
const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

// --- Answers that couldn't be sent ---
// A finished test whose answers didn't reach the server (no signal, or the page closing) is kept here
// and sent again when the device is back online. The server takes it once and ignores repeats.

const PENDING_KEY = 'linkedit-pending-tests';
/** Finished tests not yet sent, by quiz id, with the account they belong to. */
type Pending = Record<string, { userId: string; answers: SentAnswer[] }>;

let signedIn: string | null = null;
/** Whose tests to send: another account signed in on this device leaves them waiting. */
export function setPendingUser(userId: string | null) {
  signedIn = userId;
}

function readPending(): Pending {
  try {
    return JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') as Pending;
  } catch {
    return {};
  }
}

function writePending(p: Pending) {
  try {
    if (Object.keys(p).length) localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else localStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage full or blocked: the answers can only be sent now.
  }
}

function keepPending(quizId: string, answers: SentAnswer[]) {
  if (signedIn) writePending({ ...readPending(), [quizId]: { userId: signedIn, answers } });
}

/** Errors that sending again won't fix; anything else (no signal, a server restart, a signed-out session) is tried again. */
const final = (err: unknown) => err instanceof ApiError && [400, 403, 404, 409].includes(err.status);

function dropPending(quizId: string) {
  const { [quizId]: _sent, ...rest } = readPending();
  writePending(rest);
}

/**
 * Opening results makes a test's marks final, so answers still queued for it would be lost: send them
 * first, and if they can't go yet, fail (the screen offers to try again) rather than open the results.
 */
async function resultsOnceSent(quizId: string) {
  await sendPending();
  if (readPending()[quizId]?.userId === signedIn) throw new Error('answers_not_sent');
  return api.results(quizId);
}

/** Sends any finished tests still waiting for a signal. Safe to call often. */
export async function sendPending(): Promise<void> {
  for (const [quizId, p] of Object.entries(readPending())) {
    if (p.userId !== signedIn) continue;
    try {
      await api.submit(quizId, p.answers);
      dropPending(quizId);
    } catch (err) {
      if (final(err)) dropPending(quizId);
    }
  }
}

// --- S6 Today ---

export function StudentToday() {
  const today = useLoad(() => sendPending().then(() => api.studentToday()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (today.status === 'loading') return <Loading />;
  if (today.status === 'error') return <Failed onRetry={today.reload} />;
  const t = today.data;
  const overdue = t.overdue[0];

  async function startOverdue() {
    if (!overdue) return;
    setBusy(true);
    setError(false);
    try {
      const quiz = overdue.quiz ?? (await api.openOverdue(overdue.date));
      navigate(`/test/${quiz.id}`);
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  const test = t.test;
  return (
    <div className="screen">
      <div className="body">
        <div className="row" style={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <h1 className="h1" style={{ fontSize: 26 }}>
              {greeting()}, {t.firstName}
            </h1>
            {t.exams.length > 0 && (
              <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
                Preparing for {and(t.exams)}
              </div>
            )}
          </div>
          {t.streak > 0 && (
            <span className="pill flame" aria-label={`${t.streak} day streak`}>
              {plural(t.streak, 'day')}
            </span>
          )}
        </div>

        {t.profileUpdate && (
          <Link to="/settings#profile" className="banner plain-link">
            <span style={{ flex: 1 }}>
              <b>Update your profile</b>
              <br />
              <span className="banner-note">{promptText(t.profileUpdate)}</span>
            </span>
            <span className="banner-action">Update</span>
          </Link>
        )}

        {overdue && (
          <button type="button" className="banner" onClick={startOverdue} disabled={busy}>
            <Icon.clock />
            <span style={{ flex: 1 }}>
              <b>
                {t.overdue.length === 1 ? `1 overdue test from ${overdue.weekday}` : `${t.overdue.length} overdue tests, from ${overdue.weekday}`}
              </b>
              <br />
              <span className="banner-note">{overdue.quiz?.status === 'in_progress' ? 'You started it: carry on.' : 'Do it first, while you can still catch up this week.'}</span>
            </span>
            <span className="banner-action">{overdue.quiz?.status === 'in_progress' ? 'Carry on' : 'Start'}</span>
          </button>
        )}
        {error && (
          <p className="error" role="alert">
            Couldn’t open that test. Check your connection and try again.
          </p>
        )}

        <div className="card dark has-photo">
          <img className="card-photo" src="/img/blackboard.jpg" alt="" />
          <div className="label" style={{ color: 'var(--on-hero-muted)' }}>
            Today’s practice test{test?.status === 'done' ? ': done' : ''}
          </div>
          {!test ? (
            <p style={{ margin: 0, lineHeight: 1.5 }}>
              {t.dayOff ? 'No test today: your tests are on school days. Rest, or take an extra test.' : 'There are no questions for your subjects yet. We’ll add them soon.'}
            </p>
          ) : (
            <>
              <div className="row" style={{ alignItems: 'baseline', gap: 10 }}>
                <span style={{ fontSize: 30, fontWeight: 800 }}>
                  {test.status !== 'done' ? plural(test.total, 'question') : test.percent === null ? 'Test finished' : `You scored ${test.percent}%`}
                </span>
                {test.status !== 'done' && <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--on-hero-muted)' }}>{duration(test.durationSeconds)}</span>}
              </div>
              <div className="split" aria-hidden="true">
                {test.split.map((s, i) => (
                  <div key={s.subjectId} style={{ flex: s.count, background: subjectColour(i) }} />
                ))}
              </div>
              <div className="row" style={{ gap: '4px 12px', fontSize: 12.5, color: 'var(--on-hero-muted)', flexWrap: 'wrap' }}>
                {test.split.map((s) => (
                  <span key={s.subjectId}>
                    {s.shortName} {s.count}
                  </span>
                ))}
              </div>
              {test.status === 'done' ? (
                <Link to={`/test/${test.id}/results`} className="btn btn-inline btn-light">
                  See your results
                </Link>
              ) : (
                <Link to={`/test/${test.id}`} className="btn btn-inline btn-accent">
                  {test.status === 'in_progress' ? 'Carry on with the test' : 'Start the test'}
                </Link>
              )}
              {test.status === 'ready' && (
                <div style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--on-hero-muted)' }}>
                  The timer starts when you press Start. Leaving the test submits it. If you lose signal, keep going: your answers send when you’re back online.
                </div>
              )}
            </>
          )}
        </div>

        <div className="stats">
          <div className="card tight">
            <div className="stat-value">
              {t.week.done} of {t.week.of}
            </div>
            <div className="small muted" style={{ fontWeight: 600 }}>
              Tests this week
            </div>
          </div>
          <div className="card tight">
            <div className="stat-value">{t.average === null ? '–' : `${t.average}%`}</div>
            <div className="small muted" style={{ fontWeight: 600 }}>
              Average score
            </div>
          </div>
        </div>
        <Link to="/extra" className="btn btn-outline-accent">
          <span aria-hidden="true">+</span> Take an extra test
        </Link>
      </div>
      <TabBar current="/today" student />
    </div>
  );
}

function duration(seconds: number) {
  const m = minutes(seconds);
  return m === 60 ? '1 hour' : plural(m, 'minute');
}

// --- S7 The timed test ---

function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

type Chosen = Record<number, { key: string; at: string }>;

/** One question at a time, with the timer, flags and a map of every question. Leaving submits the test. */
export function StudentTest({ quizId }: { quizId: string }) {
  const [dialog, confirm] = useConfirm();
  const [quiz, setQuiz] = useState<StartedQuiz | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Chosen>({});
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [now, setNow] = useState(Date.now());
  const [waiting, setWaiting] = useState(false); // finished, but no signal to send the answers
  const offset = useRef(0); // server clock minus this device's clock
  const submitted = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  useEffect(() => {
    api.start(quizId).then(
      (q) => {
        offset.current = new Date(q.serverNow).getTime() - Date.now();
        setQuiz(q);
        setAnswers(Object.fromEntries(q.questions.filter((x) => x.chosenKey).map((x) => [x.position, { key: x.chosenKey!, at: q.serverNow }])));
      },
      (err) => {
        if (err instanceof ApiError && err.code === 'already_submitted') navigate(`/test/${quizId}/results`, { replace: true });
        else if (err instanceof ApiError && err.code === 'expired') navigate('/today', { replace: true });
        else setFailed(true);
      },
    );
  }, [quizId]);

  const toSend = () => Object.entries(answersRef.current).map(([position, a]) => ({ position: Number(position), key: a.key, at: a.at }));

  const submit = useCallback(
    async ({ keepalive = false, go = true } = {}) => {
      if (submitted.current) return;
      submitted.current = true;
      const list = toSend();
      // Kept until the server has them, so a closed page or lost signal doesn't lose them.
      keepPending(quizId, list);
      try {
        await api.submit(quizId, list, keepalive);
        dropPending(quizId);
      } catch (err) {
        if (!final(err)) {
          if (go) setWaiting(true);
          return;
        }
        dropPending(quizId); // closed already: the results are ready
      }
      if (go) navigate(`/test/${quizId}/results`, { replace: true });
    },
    [quizId],
  );

  // Back online while waiting: send, then show the results.
  useEffect(() => {
    if (!waiting) return;
    const retry = () =>
      void sendPending().then(() => {
        if (!readPending()[quizId]) navigate(`/test/${quizId}/results`, { replace: true });
      });
    window.addEventListener('online', retry);
    const t = window.setInterval(retry, 15_000);
    return () => {
      window.removeEventListener('online', retry);
      window.clearInterval(t);
    };
  }, [waiting, quizId]);

  // Leaving the page or going back submits the test.
  useEffect(() => {
    const onLeave = () => void submit({ keepalive: true, go: false });
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && submitted.current) navigate(`/test/${quizId}/results`, { replace: true });
    };
    window.addEventListener('pagehide', onLeave);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('popstate', onLeave);
    return () => {
      window.removeEventListener('pagehide', onLeave);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('popstate', onLeave);
    };
  }, [submit, quizId]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, []);

  const deadline = quiz ? new Date(quiz.startedAt).getTime() + quiz.durationSeconds * 1000 : 0;
  const left = quiz ? deadline - (now + offset.current) : 1;
  useEffect(() => {
    if (quiz && left <= 0) void submit();
  }, [quiz, left, submit]);

  if (failed) return <Failed />;
  if (!quiz) return <Loading label="Getting your test ready" />;
  if (waiting)
    return (
      <div className="screen">
        <div className="body" style={{ justifyContent: 'center', textAlign: 'center' }}>
          <h1 className="h1">Your answers are saved</h1>
          <p className="muted" style={{ lineHeight: 1.55 }}>
            There’s no signal right now. Your answers are kept on this device and send as soon as you’re back online. Then you’ll see your results.
          </p>
          <Link to="/today" className="btn btn-secondary">
            Back to Today
          </Link>
        </div>
      </div>
    );

  const total = quiz.questions.length;
  const q = quiz.questions[index]!;
  const answered = Object.keys(answers).length;
  const flagged = flags.has(q.position);

  function choose(key: string) {
    const at = new Date(Date.now() + offset.current).toISOString();
    setAnswers((a) => ({ ...a, [q.position]: { key, at } }));
    // Saved as it goes when there's signal; without it, the answer goes with the finished test.
    api.answer(quizId, q.position, key).catch((err) => {
      if (err instanceof ApiError && err.code === 'time_up') void submit();
    });
  }

  function toggleFlag() {
    setFlags((f) => {
      const next = new Set(f);
      if (next.has(q.position)) next.delete(q.position);
      else next.add(q.position);
      return next;
    });
  }

  function leave() {
    void confirm({
      title: 'Leave the test?',
      body: 'It will be submitted with the answers you have given.',
      confirmLabel: 'Leave and submit',
      cancelLabel: 'Keep going',
    }).then((ok) => {
      if (ok) void submit();
    });
  }

  async function finish() {
    const missing = total - answered;
    if (missing > 0 || flags.size) {
      const left = [missing > 0 ? plural(missing, 'unanswered question') : '', flags.size ? plural(flags.size, 'flagged question') : ''].filter(Boolean).join(' and ');
      const sure = await confirm({
        title: 'Finish the test?',
        body: `You have ${left}. Questions left unanswered are marked wrong.`,
        confirmLabel: 'Finish anyway',
        cancelLabel: 'Go back',
      });
      if (!sure) return;
    }
    void submit();
  }

  return (
    <div className="screen">
      {dialog}
      <div className="row" style={{ padding: '22px 20px 8px', gap: 10 }}>
        <button className="icon-btn" aria-label="Leave and submit the test" onClick={leave}>
          <Icon.close />
        </button>
        <div className={`timer${left < 60_000 ? ' low' : ''}`} role="timer" aria-label={`${clock(left)} left, ${answered} answered`}>
          <Icon.clock />
          <b aria-hidden="true">{clock(left)}</b>
          <span className="small" style={{ color: 'var(--on-hero-muted)' }} aria-hidden="true">
            left
          </span>
          <span className="small" style={{ marginLeft: 'auto', fontWeight: 700 }} aria-hidden="true">
            {answered} answered
          </span>
        </div>
      </div>
      <div className="body" style={{ paddingTop: 8, gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row small muted" style={{ gap: 8, fontWeight: 700 }}>
            <SubjectBackdrop subject={q.subjectName} />
            <span className="pill warn">{q.subjectName}</span>
            Question {index + 1} of {total}
          </div>
          <button type="button" className="flag-btn" aria-pressed={flagged} onClick={toggleFlag}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 21V4h11l-2 4 2 4H5" />
            </svg>
            {flagged ? 'Flagged' : 'Flag'}
          </button>
        </div>
        {(q.topicName || q.source) && (
          <div className="row small" style={{ gap: 6, flexWrap: 'wrap', marginBottom: -4 }}>
            {q.source && <span className="pill">{q.source} past question</span>}
            {q.topicName && <span className="pill soft">{q.topicName}</span>}
            {!q.source && (
              <span className="muted" style={{ fontWeight: 700 }}>
                Original, in past-paper style
              </span>
            )}
          </div>
        )}
        <h1 style={{ fontSize: 21, lineHeight: 1.4, fontWeight: 800, margin: 0, whiteSpace: 'pre-line' }}>{q.prompt}</h1>
        <div role="radiogroup" aria-label="Answer options" className="stack" style={{ gap: 8 }}>
          {q.options.map((o) => (
            <button key={o.key} type="button" role="radio" aria-checked={answers[q.position]?.key === o.key} className="option" onClick={() => choose(o.key)}>
              <span className="key">{o.key}</span>
              <span style={{ whiteSpace: 'pre-line' }}>{o.text}</span>
            </button>
          ))}
        </div>
        <div className="card tight" style={{ gap: 8 }}>
          <div className="row small muted" style={{ justifyContent: 'space-between', fontWeight: 700 }}>
            <span>All questions</span>
            <span>
              <span style={{ color: 'var(--ring-a)' }} aria-hidden="true">
                ■
              </span>{' '}
              answered{' '}
              <span style={{ color: 'var(--accent)', marginLeft: 6 }} aria-hidden="true">
                ■
              </span>{' '}
              flagged
            </span>
          </div>
          <div className="qgrid">
            {quiz.questions.map((x, i) => {
              const state = flags.has(x.position) ? 'flagged' : answers[x.position] ? 'answered' : 'open';
              return (
                <button
                  key={x.position}
                  type="button"
                  className={`qcell ${state}`}
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={`Question ${i + 1}, ${state === 'open' ? 'not answered' : state}`}
                  onClick={() => setIndex(i)}
                />
              );
            })}
          </div>
        </div>
        <div className="banner static">
          <span aria-hidden="true">⚠</span>
          <span>Leaving this screen or closing the app submits your test.</span>
        </div>
      </div>
      <div className="footer row">
        <button className="btn btn-secondary" onClick={() => setIndex((i) => i - 1)} disabled={index === 0}>
          Previous
        </button>
        <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setIndex((i) => i + 1)} disabled={index === total - 1}>
          Next
        </button>
        <button className="btn btn-accent btn-inline" onClick={finish}>
          Finish
        </button>
      </div>
    </div>
  );
}

// --- S8 Results and review ---

function compare(r: Results) {
  if (r.lastWeekPercent === null) return '';
  if (r.percent > r.lastWeekPercent) return ` Up from ${r.lastWeekPercent}% last week.`;
  if (r.percent < r.lastWeekPercent) return ` Down from ${r.lastWeekPercent}% last week.`;
  return ' The same as last week.';
}

/** "Chemistry: mole calculations", without repeating the subject if the topic already names it. */
function topicLabel(shortName: string, topicName: string) {
  return topicName.toLowerCase().startsWith(shortName.toLowerCase()) ? topicName : `${shortName}: ${topicName}`;
}

export function StudentResults({ quizId }: { quizId: string }) {
  const results = useLoad(() => resultsOnceSent(quizId), [quizId]);
  if (results.status === 'loading') return <Loading label="Marking your answers" />;
  if (results.status === 'error') return <Failed onRetry={results.reload} />;
  const r = results.data;
  return (
    <div className="screen">
      <div className="body">
        <div className="card row" style={{ gap: 18 }}>
          <ScoreRing percent={r.percent} size={100} />
          <div className="stack" style={{ gap: 4 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>
              {r.correct} of {r.total} correct
            </h1>
            <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.45, margin: 0 }}>
              {r.kind === 'extra' ? 'Extra test. ' : r.late ? 'Overdue test, done late. ' : ''}
              Finished in {plural(Math.max(1, minutes(r.secondsTaken)), 'minute')}.{compare(r)}
            </p>
          </div>
        </div>
        <div className="card">
          {r.bySubject.map((s, i) => (
            <BarRow key={s.subjectId} wide label={s.shortName} percent={(s.correct / s.total) * 100} colour={subjectColour(i)} value={`${s.correct}/${s.total}`} />
          ))}
        </div>
        {r.practiseNext.length > 0 && (
          <div className="card" style={{ gap: 8 }}>
            <h2 className="h2" style={{ fontSize: 14 }}>
              Practise next
            </h2>
            <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--text-2)' }}>
              {r.practiseNext.map((t) => (
                <div key={`${t.shortName}/${t.topicName}`}>
                  {topicLabel(t.shortName, t.topicName)} ({t.correct} of {t.total})
                </div>
              ))}
            </div>
          </div>
        )}
        <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: 0 }}>
          Every answer is explained in the review.
        </p>
      </div>
      <div className="row" style={{ gap: 10, padding: '0 20px 12px' }}>
        <Link to={`/test/${r.id}/review`} className="btn btn-secondary" style={{ flex: 1 }}>
          Review answers
        </Link>
        <Link to="/today" className="btn btn-primary" style={{ flex: 1 }}>
          Done
        </Link>
      </div>
      <TabBar current="/history" student />
    </div>
  );
}

export function StudentReview({ quizId }: { quizId: string }) {
  const results = useLoad(() => resultsOnceSent(quizId), [quizId]);
  const [onlyMissed, setOnlyMissed] = useState(false);
  if (results.status === 'loading') return <Loading />;
  if (results.status === 'error') return <Failed onRetry={results.reload} />;
  const r = results.data;
  const shown = onlyMissed ? r.review.filter((x) => !x.correct) : r.review;
  return (
    <div className="screen">
      <div className="body">
        <div className="row">
          <Link to={`/test/${r.id}/results`} className="icon-btn" aria-label="Back to results">
            <Icon.back />
          </Link>
          <span className="label muted">Results</span>
        </div>
        <h1 className="h1">Review answers</h1>
        <div className="chips" role="group" aria-label="Show">
          <button type="button" className="chip" aria-pressed={!onlyMissed} onClick={() => setOnlyMissed(false)}>
            All {r.total}
          </button>
          <button type="button" className="chip" aria-pressed={onlyMissed} onClick={() => setOnlyMissed(true)}>
            Missed {r.total - r.correct}
          </button>
        </div>
        {shown.length === 0 && <p className="muted">Every answer right. Well done.</p>}
        {shown.map((m) => (
          <article key={m.position} className="card" style={{ borderRadius: 16, padding: '14px 16px', gap: 8 }}>
            <div className="row small muted" style={{ gap: 8, fontWeight: 700, flexWrap: 'wrap' }}>
              <span className={`pill${m.correct ? '' : ' warn'}`}>{m.correct ? 'Right' : m.chosenKey ? 'Missed' : 'Not answered'}</span>
              Question {m.position}, {topicLabel(m.shortName, m.topicName || m.shortName)}
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.4, whiteSpace: 'pre-line' }}>{m.prompt}</div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-2)' }}>
              {!m.correct && (
                <>
                  <b>Your answer:</b> {m.chosenText ?? 'Not answered'}
                  <br />
                </>
              )}
              <b style={{ color: 'var(--primary)' }}>Right answer:</b> {m.answerText}
            </div>
            {m.explanation && (
              <p className="muted" style={{ fontSize: 13, lineHeight: 1.5, margin: 0 }}>
                {m.explanation}
              </p>
            )}
          </article>
        ))}
      </div>
      <TabBar current="/history" student />
    </div>
  );
}

// --- S11 History ---

const FILTERS: { id: 'all' | StudentHistory['rows'][number]['type']; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'daily', label: 'Daily' },
  { id: 'extra', label: 'Extra' },
  { id: 'overdue', label: 'Overdue' },
];

const TYPE_LABEL = { daily: 'Daily', extra: 'Extra', overdue: 'Overdue' } as const;

export function StudentHistoryScreen() {
  const history = useLoad(() => sendPending().then(() => api.studentHistory()));
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [view, setView] = useState<'tests' | 'subjects'>('tests');
  if (history.status === 'loading') return <Loading />;
  if (history.status === 'error') return <Failed onRetry={history.reload} />;
  const h = history.data;
  const rows = h.rows.filter((r) => filter === 'all' || r.type === filter);
  const stats = [
    { value: String(h.testsThisMonth), label: `Tests in ${h.month}` },
    { value: h.average === null ? '–' : `${h.average}%`, label: 'Average score' },
    { value: String(h.extrasThisMonth), label: 'Extra tests' },
  ];
  return (
    <div className="screen">
      <div className="body" style={{ gap: 12 }}>
        <h1 className="h1" style={{ fontSize: 26 }}>
          Test history
        </h1>
        <div className="segmented" role="tablist" aria-label="History view">
          {(['tests', 'subjects'] as const).map((v) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}>
              {v === 'tests' ? 'Tests' : 'By subject'}
            </button>
          ))}
        </div>
        {view === 'subjects' ? (
          <SubjectResults load={(range) => api.studentResults(range)} />
        ) : (
          <>
            <div className="stats three">
              {stats.map((s) => (
                <div key={s.label} className="card tight">
                  <div className="stat-value" style={{ fontSize: 19 }}>
                    {s.value}
                  </div>
                  <div className="small muted" style={{ fontWeight: 600, fontSize: 11.5 }}>
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
            <div className="chips" role="group" aria-label="Show tests">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            {rows.length === 0 ? (
              <p className="muted" style={{ fontSize: 14 }}>
                {h.rows.length === 0 ? 'Your finished tests show here.' : 'No tests of this kind yet.'}
              </p>
            ) : (
              <div className="card history-list">
                {rows.map((r) => {
                  const d = new Date(`${r.date}T00:00:00Z`);
                  return (
                    <Link key={r.id} to={`/test/${r.id}/results`} className="history-row">
                      <div className="history-date">
                        <b>{d.getUTCDate()}</b>
                        {d.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.4 }}>
                        <span className={`pill ${r.type === 'extra' ? 'warn' : r.type === 'overdue' ? 'soft' : ''}`} style={{ fontSize: 11 }}>
                          {TYPE_LABEL[r.type]}
                        </span>
                        <br />
                        <span style={{ fontWeight: 600, color: 'var(--text-2)' }}>{r.what}</span>
                      </div>
                      <div className="small muted" style={{ textAlign: 'right', lineHeight: 1.3 }}>
                        <b style={{ display: 'block', fontSize: 16, color: 'var(--text)' }}>{r.percent === null ? '–' : `${r.percent}%`}</b>
                        {r.minutes} min
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
      <div style={{ padding: '0 20px 12px' }}>
        <Link to="/extra" className="btn btn-accent">
          <span aria-hidden="true">+</span> Take an extra test
        </Link>
      </div>
      <TabBar current="/history" student />
    </div>
  );
}

// --- S12 Extra test ---

const SOURCES: { id: ExtraSource; label: string; words: string }[] = [
  { id: 'weak', label: 'Weak topics', words: 'from topics you find hard' },
  { id: 'new', label: 'New', words: 'you haven’t seen before' },
  { id: 'missed', label: 'Missed', words: 'you got wrong before' },
  { id: 'mixed', label: 'Mixed', words: 'from a mix of everything' },
];
const STEP = 5;
const MAX_TOTAL = 60;

const EXTRA_ERRORS: Record<string, string> = {
  nothing_missed: 'You haven’t got any of those wrong yet. Choose another kind of question.',
  no_questions: 'There are no questions left of that kind in those subjects. Try Mixed.',
  unknown_subject: 'Some of those subjects don’t have questions yet. Choose others.',
  too_many_extra: 'That’s 10 extra tests today. Come back tomorrow for more.',
};

export function StudentExtra({ me: _me }: { me: Me }) {
  const settings = useLoad(() => api.settings());
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [from, setFrom] = useState<ExtraSource>('weak');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (settings.status === 'loading') return <Loading />;
  if (settings.status === 'error') return <Failed onRetry={settings.reload} />;
  const subjects = settings.data.subjects;
  const n = counts ?? Object.fromEntries(subjects.map((s, i) => [s.id, i === 0 ? 10 : 0]));
  const total = Object.values(n).reduce((a, b) => a + b, 0);
  const set = (id: string, v: number) => {
    setError(null);
    setCounts({ ...n, [id]: Math.max(0, v) });
  };
  const source = SOURCES.find((s) => s.id === from)!;

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const quiz = await api.extraTest(
        Object.fromEntries(Object.entries(n).filter(([, v]) => v > 0)),
        from,
      );
      navigate(`/test/${quiz.id}`);
    } catch (err) {
      setError((err instanceof ApiError && EXTRA_ERRORS[err.code]) || 'Couldn’t make the test. Check your connection and try again.');
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="body" style={{ gap: 11 }}>
        <div className="row">
          <Link to="/history" className="icon-btn" aria-label="Back to test history">
            <Icon.back />
          </Link>
          <span className="label muted">Test history</span>
        </div>
        <h1 className="h1" style={{ fontSize: 27 }}>
          Take an extra test
        </h1>
        <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.5, margin: 0 }}>
          Choose how many questions you want from each subject. It doesn’t replace your daily test.
        </p>
        <div className="card" style={{ padding: '2px 14px', gap: 0 }}>
          {subjects.map((s) => (
            <div key={s.id} className="extra-row">
              <SubjectPicture subject={s.name} />
              <span style={{ flex: 1, fontSize: 14.5, fontWeight: 700, color: n[s.id] ? 'var(--text)' : 'var(--text-2)' }}>{s.name}</span>
              <div className="stepper small-stepper" role="group" aria-label={s.name}>
                <button type="button" aria-label={`Fewer ${s.name} questions`} disabled={!n[s.id]} onClick={() => set(s.id, (n[s.id] ?? 0) - STEP)}>
                  −
                </button>
                <output aria-live="polite">{n[s.id] ?? 0}</output>
                <button type="button" aria-label={`More ${s.name} questions`} disabled={total + STEP > MAX_TOTAL} onClick={() => set(s.id, (n[s.id] ?? 0) + STEP)}>
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 13, fontWeight: 700 }} id="extra-from">
          Questions from
        </div>
        <div className="source-grid" role="group" aria-labelledby="extra-from">
          {SOURCES.map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={from === s.id} onClick={() => (setError(null), setFrom(s.id))}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="card row" style={{ gap: 12, padding: '12px 14px' }}>
          <div className="count-box" aria-hidden="true">
            {total}
          </div>
          <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
            <b>
              {plural(total, 'question')} in {plural(total, 'minute')}
            </b>
            <br />
            <span className="muted">{total ? `Questions ${source.words}. Saved to your history.` : 'Add questions from at least one subject.'}</span>
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div style={{ padding: '8px 20px 12px' }}>
        <button className="btn btn-accent" onClick={start} disabled={busy || total === 0}>
          Start the extra test
        </button>
      </div>
      <TabBar current="/history" student />
    </div>
  );
}
