import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Me, type QuizSummary, type StartedQuiz } from '../api';
import { Link, navigate } from '../router';
import { BarRow, Failed, firstName, Icon, Loading, ScoreRing, subjectColour, TabBar, useConfirm } from '../ui';
import { isTrack, SubjectBackdrop, TrackIcon } from '../art';
import { useLoad } from '../useLoad';
import { ProjectCard } from './Project';

function greeting(now = new Date()) {
  const h = now.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function minutes(seconds: number) {
  return Math.round(seconds / 60);
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** 05 Today */
export function Today({ me }: { me: Me }) {
  const today = useLoad(() => api.today());
  if (today.status === 'loading') return <Loading />;
  if (today.status === 'error') return <Failed onRetry={today.reload} />;
  const { quiz, streak, focus, project, restDay } = today.data;

  return (
    <div className="screen">
      <div className="body">
        <div className="row" style={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <h1 className="h1" style={{ fontSize: 26 }}>
              {greeting()}, {firstName(me.name)}
            </h1>
            <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
              {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
            </div>
          </div>
          {streak > 0 && (
            <span className="pill flame" aria-label={`${streak} day streak`}>
              <Icon.flame />
              {plural(streak, 'day')}
            </span>
          )}
        </div>
        {restDay ? <RestDayCard /> : <QuizCard quiz={quiz} />}
        {project && <ProjectCard project={project} />}
        {focus.length > 0 && (
          <div className="card">
            <h2 className="label muted">Focus topics this week</h2>
            {focus.map((t, i) => (
              <BarRow key={t.topicId} label={t.topicName} percent={t.percent} colour={i % 2 ? 'var(--ring-a)' : 'var(--ring-b)'} value={`${t.percent}%`} />
            ))}
          </div>
        )}
      </div>
      <TabBar current="/today" />
    </div>
  );
}

function RestDayCard() {
  return (
    <div className="card dark">
      <div className="label" style={{ color: 'var(--on-hero-muted)' }}>
        Today’s quiz
      </div>
      <div style={{ fontSize: 23, fontWeight: 800, lineHeight: 1.2 }}>Rest day</div>
      <p style={{ margin: 0 }}>No quiz today. Your streak is safe. You can change your test days in Settings.</p>
    </div>
  );
}

function QuizCard({ quiz }: { quiz: QuizSummary | null }) {
  if (!quiz) {
    return (
      <div className="card dark">
        <div className="label" style={{ color: 'var(--on-hero-muted)' }}>
          Today’s quiz
        </div>
        <p>There are no questions for your subjects yet. Try other subjects in Settings.</p>
      </div>
    );
  }
  const action =
    quiz.status === 'ready'
      ? { to: `/quiz/${quiz.id}/notes`, text: 'Read the notes and start' }
      : quiz.status === 'in_progress'
        ? { to: `/quiz/${quiz.id}`, text: 'Carry on with the quiz' }
        : { to: `/quiz/${quiz.id}/results`, text: 'See your results' };
  return (
    <div className="card dark">
      <div className="label" style={{ color: 'var(--on-hero-muted)' }}>
        Today’s quiz{quiz.status === 'done' ? ': done' : ''}
      </div>
      <div style={{ fontSize: 23, fontWeight: 800, lineHeight: 1.2 }}>
        {quiz.status === 'done' ? `You scored ${quiz.percent}%` : `${plural(quiz.total, 'question')} in ${plural(minutes(quiz.durationSeconds), 'minute')}`}
      </div>
      <div className="split" aria-hidden="true">
        {quiz.split.map((s, i) => (
          <div key={s.subjectId} style={{ flex: s.count, background: subjectColour(i) }} />
        ))}
      </div>
      <div className="row" style={{ gap: 12, fontSize: 12.5, color: 'var(--on-hero-muted)', flexWrap: 'wrap' }}>
        {quiz.split.map((s) => (
          <span key={s.subjectId} className="row" style={{ gap: 6 }}>
            <TrackIcon subject={s.shortName} size={20} />
            {s.shortName} {s.count}
          </span>
        ))}
      </div>
      <Link to={action.to} className={`btn btn-inline ${quiz.status === 'done' ? 'btn-light' : 'btn-accent'}`}>
        {action.text}
      </Link>
    </div>
  );
}

/** 06 Study notes */
export function Notes({ quizId }: { quizId: string }) {
  const quiz = useLoad(() => api.quiz(quizId), [quizId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const moveOn = quiz.status === 'ready' && quiz.data.status !== 'ready' ? quiz.data : null;
  useEffect(() => {
    // Notes are only for a quiz not yet started.
    if (moveOn) navigate(moveOn.status === 'done' ? `/quiz/${moveOn.id}/results` : `/quiz/${moveOn.id}`, { replace: true });
  }, [moveOn]);
  if (quiz.status === 'loading' || moveOn) return <Loading label="Getting your test ready" />;
  if (quiz.status === 'error') return <Failed onRetry={quiz.reload} />;
  const q = quiz.data;

  const bySubject = new Map<string, typeof q.notes>();
  for (const n of q.notes) bySubject.set(n.subjectName, [...(bySubject.get(n.subjectName) ?? []), n]);

  async function start() {
    setBusy(true);
    setError(false);
    try {
      await api.start(q.id);
      navigate(`/quiz/${q.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'expired') return navigate('/today', { replace: true });
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="body">
        <div className="row">
          <Link to="/today" className="icon-btn" aria-label="Back to Today">
            <Icon.back />
          </Link>
          <span className="label muted">{q.kind === 'practice' ? 'Practice round' : 'Today’s quiz'}</span>
        </div>
        <h1 className="h1">Read before you start</h1>
        <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.55 }}>
          Short notes on today’s topics. Take your time: the {minutes(q.durationSeconds)}-minute timer starts when you press Start the quiz. Leaving
          the quiz submits it.
        </p>
        {[...bySubject.entries()].map(([subject, notes], i) => (
          <section key={subject} className="card">
            <h2 className="row h2" style={{ gap: 8 }}>
              {isTrack(subject) ? (
                <TrackIcon subject={subject} size={30} />
              ) : (
                <span className="swatch" style={{ background: subjectColour(i) }} aria-hidden="true" />
              )}
              {subject}
            </h2>
            {notes.map((n) => (
              <p key={n.topicName} style={{ fontSize: 14.5, lineHeight: 1.55 }}>
                <b>{n.topicName}.</b> {n.notes}
              </p>
            ))}
          </section>
        ))}
        {error && (
          <p className="error" role="alert">
            Couldn’t start the quiz. Please try again.
          </p>
        )}
      </div>
      <div className="footer">
        <button className="btn btn-accent" onClick={start} disabled={busy}>
          Start the quiz
        </button>
      </div>
    </div>
  );
}

function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** 07 Question: one question at a time, with the timer. Leaving submits the quiz. */
export function Quiz({ quizId }: { quizId: string }) {
  const [dialog, confirm] = useConfirm();
  const [quiz, setQuiz] = useState<StartedQuiz | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [now, setNow] = useState(Date.now());
  const [submitError, setSubmitError] = useState(false);
  const offset = useRef(0); // server clock minus this device's clock
  const submitted = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  useEffect(() => {
    api.start(quizId).then(
      (q) => {
        offset.current = new Date(q.serverNow).getTime() - Date.now();
        setQuiz(q);
        setAnswers(Object.fromEntries(q.questions.filter((x) => x.chosenKey).map((x) => [x.position, x.chosenKey!])));
      },
      (err) => {
        if (err instanceof ApiError && err.code === 'already_submitted') navigate(`/quiz/${quizId}/results`, { replace: true });
        else setFailed(true);
      },
    );
  }, [quizId]);

  const submit = useCallback(
    async ({ keepalive = false, go = true } = {}) => {
      if (submitted.current) return;
      submitted.current = true;
      setSubmitError(false);
      const list = Object.entries(answersRef.current).map(([position, key]) => ({ position: Number(position), key }));
      try {
        await api.submit(quizId, list, keepalive);
      } catch (err) {
        // Already submitted (or timed out and closed by the server): the results are ready.
        const closed = err instanceof ApiError && err.status === 409;
        if (!closed) {
          submitted.current = false;
          if (go) setSubmitError(true);
          return;
        }
      }
      if (go) navigate(`/quiz/${quizId}/results`, { replace: true });
    },
    [quizId],
  );

  // Leaving the page or going back submits the quiz.
  useEffect(() => {
    const onHide = () => void submit({ keepalive: true, go: false });
    const onBack = () => void submit({ keepalive: true, go: false });
    // Back on the page from the browser's cache after leaving: the quiz was submitted, so show results.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && submitted.current) navigate(`/quiz/${quizId}/results`, { replace: true });
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('popstate', onBack);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('popstate', onBack);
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

  const q = quiz.questions[index]!;
  const last = index === quiz.questions.length - 1;
  const answered = Object.keys(answers).length;

  function choose(key: string) {
    setAnswers((a) => ({ ...a, [q.position]: key }));
    api.answer(quizId, q.position, key).catch((err) => {
      if (err instanceof ApiError && err.code === 'time_up') void submit();
    });
  }

  function leave() {
    void confirm({
      title: 'Leave the quiz?',
      body: 'It will be submitted with the answers you have given.',
      confirmLabel: 'Leave and submit',
      cancelLabel: 'Keep going',
    }).then((ok) => {
      if (ok) void submit();
    });
  }

  return (
    <div className="screen">
      {dialog}
      <div className="row" style={{ padding: '22px 20px 8px' }}>
        <button className="icon-btn" aria-label="Leave and submit the quiz" onClick={leave}>
          <Icon.close />
        </button>
        <div className={`timer${left < 60_000 ? ' low' : ''}`} role="timer" aria-label={`${clock(left)} left`}>
          <Icon.clock />
          <b aria-hidden="true">{clock(left)}</b>
          <span className="small" style={{ color: 'var(--on-hero-muted)' }} aria-hidden="true">
            left
          </span>
          <div className="bar" aria-hidden="true">
            <div style={{ width: `${(left / (quiz.durationSeconds * 1000)) * 100}%`, background: 'var(--ring-b)' }} />
          </div>
        </div>
        <span className="label" style={{ color: 'var(--text-2)', fontWeight: 800 }}>
          {index + 1} of {quiz.questions.length}
        </span>
      </div>
      <div className="body" style={{ paddingTop: 18 }}>
        <div className="row label muted" style={{ gap: 8, fontWeight: 600 }}>
          <SubjectBackdrop subject={q.subjectName} />
          <span className="pill">{q.subjectName}</span>
          {q.topicName}
        </div>
        <h1 style={{ fontSize: 22, lineHeight: 1.4, fontWeight: 800 }}>{q.prompt}</h1>
        <div role="radiogroup" aria-label="Answer options" className="stack" style={{ marginTop: 6 }}>
          {q.options.map((o) => (
            <button key={o.key} type="button" role="radio" aria-checked={answers[q.position] === o.key} className="option" onClick={() => choose(o.key)}>
              <span className="key">{o.key}</span>
              <span className={/[<>=(){}[\];]|\b[A-Z]{3,}\b|\w+\.\w+\(/.test(o.text) ? 'mono' : ''}>{o.text}</span>
            </button>
          ))}
        </div>
        <p className="small muted">
          {answered} of {quiz.questions.length} answered
        </p>
        {submitError && (
          <p className="error" role="alert">
            Couldn’t send your answers. Check your connection and press Submit again.
          </p>
        )}
      </div>
      <div className="footer row">
        <button className="btn btn-secondary" onClick={() => setIndex((i) => i - 1)} disabled={index === 0}>
          Back
        </button>
        {last || submitError ? (
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => void submit()}>
            Submit answers
          </button>
        ) : (
          <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => setIndex((i) => i + 1)}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}

/** 08 Results */
export function Results({ quizId }: { quizId: string }) {
  const results = useLoad(() => api.results(quizId), [quizId]);
  const [busy, setBusy] = useState(false);
  if (results.status === 'loading') return <Loading label="Marking your answers" />;
  if (results.status === 'error') return <Failed onRetry={results.reload} />;
  const r = results.data;
  const missed = r.review.filter((x) => !x.correct);

  async function practice() {
    setBusy(true);
    try {
      const p = await api.practice(r.id);
      navigate(`/quiz/${p.id}/notes`);
    } catch {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="body">
        <div className="card row" style={{ gap: 18 }}>
          <ScoreRing percent={r.percent} />
          <div className="stack" style={{ gap: 4 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800 }}>
              {r.correct} of {r.total} correct
            </h1>
            <p className="muted" style={{ fontSize: 13.5, lineHeight: 1.45 }}>
              Finished in {Math.max(1, minutes(r.secondsTaken))} of {minutes(r.durationSeconds)} minutes.
              {r.kind === 'daily' && missed.length > 0 && ' Missed questions come back in 3 days.'}
            </p>
          </div>
        </div>
        <div className="card">
          {r.bySubject.map((s, i) => (
            <BarRow key={s.subjectId} wide label={s.shortName} percent={(s.correct / s.total) * 100} colour={subjectColour(i)} value={`${s.correct}/${s.total}`} />
          ))}
        </div>
        <h2 className="h2" style={{ marginTop: 2 }}>
          Review
        </h2>
        {missed.length === 0 && <p className="muted">Every answer right. Well done.</p>}
        {missed.map((m) => (
          <article key={m.position} className="card" style={{ borderRadius: 16, padding: '14px 16px', gap: 8 }}>
            <div className="row small muted" style={{ gap: 8, fontWeight: 700 }}>
              <span className="pill warn">Missed</span>
              Question {m.position}, {m.shortName}
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.4 }}>{m.prompt}</div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-2)' }}>
              <b>Your answer:</b> {m.chosenText ?? 'Not answered'}
              <br />
              <b style={{ color: 'var(--primary)' }}>Right answer:</b> {m.answerText}
            </div>
            <p className="muted" style={{ fontSize: 13, lineHeight: 1.5 }}>
              {m.explanation}
            </p>
          </article>
        ))}
      </div>
      <div className="row" style={{ gap: 10, padding: '12px 20px' }}>
        {missed.length > 0 && (
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={practice} disabled={busy}>
            Practice round
          </button>
        )}
        <Link to={r.kind === 'daily' ? '/progress' : '/today'} className="btn btn-primary" style={{ flex: 1 }}>
          {r.kind === 'daily' ? 'See progress' : 'Back to Today'}
        </Link>
      </div>
      <TabBar current="" />
    </div>
  );
}

/** 09 Progress */
export function ProgressScreen() {
  const progress = useLoad(() => api.progress());
  if (progress.status === 'loading') return <Loading />;
  if (progress.status === 'error') return <Failed onRetry={progress.reload} />;
  const p = progress.data;
  const stats = [
    { value: plural(p.streak, 'day'), label: 'Current streak' },
    { value: p.accuracy === null ? '–' : `${p.accuracy}%`, label: 'All-time accuracy' },
    { value: String(p.quizzesDone), label: 'Quizzes done' },
    { value: String(p.projectsHandedIn), label: 'Projects handed in' },
  ];
  return (
    <div className="screen">
      <div className="body">
        <h1 className="h1" style={{ fontSize: 26 }}>
          Progress
        </h1>
        <div className="stats">
          {stats.map((s) => (
            <div key={s.label} className="card tight">
              <div className="stat-value">{s.value}</div>
              <div className="small muted" style={{ fontWeight: 600 }}>
                {s.label}
              </div>
            </div>
          ))}
        </div>
        <div className="card" style={{ padding: '16px 16px 10px' }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <h2 className="h2">Score trend</h2>
            <span className="small muted">Last {p.trend.length > 1 ? `${p.trend.length} quizzes` : 'quiz'}</span>
          </div>
          {p.trend.length < 2 ? (
            <p className="muted" style={{ fontSize: 14 }}>
              Your trend appears after your second daily quiz.
            </p>
          ) : (
            <TrendChart trend={p.trend} subjects={p.subjects} />
          )}
        </div>
        <div className="card">
          <h2 className="h2">Topics to focus on</h2>
          {p.focus.length === 0 ? (
            <p className="muted" style={{ fontSize: 14 }}>
              Nothing stands out yet. Topics show here once you’ve answered a few questions on them.
            </p>
          ) : (
            p.focus.map((t, i) => <BarRow key={t.topicId} label={t.topicName} percent={t.percent} colour={i % 2 ? 'var(--ring-a)' : 'var(--ring-b)'} value={`${t.percent}%`} />)
          )}
        </div>
      </div>
      <TabBar current="/progress" />
    </div>
  );
}

function TrendChart({ trend, subjects }: { trend: { date: string; percent: number; bySubject: Record<string, number> }[]; subjects: { id: string; shortName: string }[] }) {
  const W = 318;
  const H = 120;
  const x = (i: number) => 4 + (i * (W - 8)) / Math.max(1, trend.length - 1);
  const y = (pct: number) => 110 - pct;
  const line = (values: (number | undefined)[]) =>
    values
      .map((v, i) => (v === undefined ? null : `${x(i)},${y(v)}`))
      .filter(Boolean)
      .join(' ');
  const first = trend[0]!.percent;
  const last = trend[trend.length - 1]!.percent;
  const series = [
    { key: 'overall', label: 'Overall', colour: 'var(--text)', width: 3, points: line(trend.map((t) => t.percent)) },
    ...subjects.slice(0, 3).map((s, i) => ({ key: s.id, label: s.shortName, colour: subjectColour(i), width: 2, points: line(trend.map((t) => t.bySubject[s.id])) })),
  ];
  return (
    <>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Overall score went from ${first} to ${last} percent over the last ${trend.length} quizzes`} style={{ display: 'block', marginTop: 8 }}>
        {[10, 60, 110].map((ly) => (
          <line key={ly} x1="0" y1={ly} x2={W} y2={ly} stroke="var(--soft)" />
        ))}
        {series.map((s) => (
          <polyline key={s.key} points={s.points} fill="none" stroke={s.colour} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" opacity={s.key === 'overall' ? 1 : 0.8} />
        ))}
      </svg>
      <div className="row small muted" style={{ gap: 14, marginTop: 4, flexWrap: 'wrap' }}>
        {series.map((s) => (
          <span key={s.key}>
            <span style={{ display: 'inline-block', width: 10, height: 3, background: s.colour, verticalAlign: 'middle', marginRight: 5 }} />
            {s.label}
          </span>
        ))}
      </div>
    </>
  );
}
