import { useEffect, useState, type FormEvent } from 'react';
import { currentAppearance } from '../theme';
import { api, ApiError, localTimeZone, type Me, type Subject } from '../api';
import { InstallButton } from '../InstallButton';
import { Link, navigate } from '../router';
import { Avatar, Brand, Icon, StepHeader, Stepper, subjectColour, Switch, firstName } from '../ui';
import { useLoad } from '../useLoad';

/** 01 Landing */
export function Landing() {
  const paths = [
    {
      colour: 'var(--ring-a)',
      title: 'Exam practice, ages 13 to 20',
      text: 'A 60-question timed test every day for WAEC, NECO, JAMB and BECE. Under 18s need a parent’s approval.',
    },
    {
      colour: 'var(--ring-b)',
      title: 'Skills and projects, 21 and over',
      text: 'A short timed quiz daily and a project every week in data, web development and credit risk.',
    },
    {
      colour: 'var(--subject-3)',
      title: 'Parents and tutors',
      text: 'Parents get a progress email every Saturday. Tutors set and adjust their students’ practice.',
    },
  ];
  return (
    <div className="landing">
      <header className="landing-top">
        <Brand />
        <InstallButton className="btn btn-outline-dark" />
      </header>
      <main className="landing-grid">
        <div className="landing-hero">
          <h1>Practise every day. Prove what you know.</h1>
          <p>
            Timed daily tests for exam students, hands-on projects for adults learning new skills, and progress that parents and tutors can
            follow.
          </p>
          <div className="row" style={{ gap: 6 }} aria-hidden="true">
            {paths.map((p) => (
              <div key={p.title} style={{ flex: 1, height: 8, borderRadius: 999, background: p.colour }} />
            ))}
          </div>
        </div>
        <ul className="landing-paths">
          {paths.map((p) => (
            <li key={p.title}>
              <span className="swatch" style={{ background: p.colour, marginTop: 5 }} aria-hidden="true" />
              <span>
                <b>{p.title}</b>
                <br />
                <span className="landing-path-text">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="landing-cta">
          <a className="btn btn-light" href="/auth/google">
            <GoogleMark />
            Continue with Google
          </a>
          <p>
            Already signed up?{' '}
            <a href="/auth/google" style={{ color: 'var(--on-hero-muted)', fontWeight: 700 }}>
              Sign in
            </a>
          </p>
        </div>
      </main>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.8 6C12.3 13.4 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.4 28.8c-.5-1.5-.8-3.1-.8-4.8s.3-3.3.8-4.8l-7.8-6C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-3.9-13.6-9.7l-7.8 6C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/** 02 After Google sign-in */
export function Welcome({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  return (
    <div className="screen">
      <div className="body roomy">
        <Brand />
        <div className="stack center" style={{ marginTop: 48, alignItems: 'center', gap: 14 }}>
          <Avatar name={me.name} src={me.pictureUrl} size={88} />
          <h1 className="h1" style={{ fontSize: 30, marginTop: 8 }}>
            Welcome, {firstName(me.name)}
          </h1>
          <p className="muted" style={{ fontSize: 15, lineHeight: 1.5 }}>
            Signed in with Google as
            <br />
            <b style={{ color: 'var(--text-2)', overflowWrap: 'anywhere' }}>{me.email}</b>
          </p>
        </div>
        <div className="card" style={{ borderRadius: 18, gap: 12 }}>
          <h2 className="h2">Two quick steps to set up</h2>
          {['Who is signing up, and your date of birth', 'Your subjects or exams'].map((t, i) => (
            <div key={t} className="row" style={{ fontSize: 14.5 }}>
              <span className="pill" style={{ width: 26, height: 26, borderRadius: 8, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {i + 1}
              </span>
              {t}
            </div>
          ))}
        </div>
        <p className="muted center" style={{ fontSize: 13, lineHeight: 1.5 }}>
          linkedIt only gets your name, email and profile picture from Google.
        </p>
        <div className="stack push" style={{ gap: 12 }}>
          <Link to="/onboarding/about" className="btn btn-primary">
            Let’s set up
          </Link>
          <button className="link-btn" onClick={onSignOut}>
            Not you? Use another account
          </button>
        </div>
      </div>
    </div>
  );
}

type Who = 'adult' | 'student' | 'tutor';

const WHO: { key: Who; title: string; desc: string; note: string }[] = [
  {
    key: 'adult',
    title: 'Adult learner',
    desc: 'Skills, a daily quiz and weekly projects',
    note: 'Your date of birth is never shown to anyone. Adult learners are 21 or over; younger learners are moved to the student sign-up.',
  },
  {
    key: 'student',
    title: 'Student, 13 to 20',
    desc: 'WAEC, NECO, JAMB and BECE practice',
    note: 'If you are under 18, a parent or guardian approves your account by email before you start.',
  },
  {
    key: 'tutor',
    title: 'Tutor',
    desc: 'Set and follow your students’ practice',
    note: 'Tutors must be 18 or over, and we verify every tutor before students can add them.',
  },
];

/** Validates a day/month/year entry; returns 'YYYY-MM-DD' or an error message. */
export function parseDateOfBirth(day: string, month: string, year: string, today = new Date()): { date: string } | { error: string } {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (![d, m, y].every(Number.isInteger) || !day || !month || year.length !== 4) return { error: 'Enter your date of birth as numbers, like 14 06 1994.' };
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return { error: 'That date doesn’t exist. Check the day and month.' };
  if (date.getTime() > today.getTime() || y < today.getUTCFullYear() - 120) return { error: 'Check the year.' };
  return { date: date.toISOString().slice(0, 10) };
}

/** 03 About you: who and age */
export function About({ onSignedOut, onAgeChecked }: { onSignedOut: () => void; onAgeChecked: () => Promise<void> }) {
  const [who, setWho] = useState<Who>('adult');
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tutorSoon, setTutorSoon] = useState(false);
  const current = WHO.find((w) => w.key === who)!;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const dob = parseDateOfBirth(day.trim(), month.trim(), year.trim());
    if ('error' in dob) return setError(dob.error);
    if (who === 'tutor') return setTutorSoon(true);
    setBusy(true);
    try {
      const { route } = await api.checkAge(dob.date);
      if (route === 'adult') await onAgeChecked(); // so set-up sees the new age band
      navigate(route === 'adult' ? '/onboarding/setup' : '/onboarding/student');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'too_young') {
        onSignedOut();
        navigate('/too-young', { replace: true });
      } else setError('We couldn’t check that. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (tutorSoon) {
    return (
      <div className="screen">
        <div className="body roomy">
          <StepHeader step={1} of={2} back="/welcome" />
          <h1 className="h1">Tutor sign-up opens soon</h1>
          <p className="muted" style={{ lineHeight: 1.55 }}>
            We’re building tutor accounts next. Until then you can sign up as an adult learner if you’re 21 or over.
          </p>
          <button className="btn btn-secondary push" onClick={() => setTutorSoon(false)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <div className="body" style={{ gap: 11 }}>
        <StepHeader step={1} of={2} back="/welcome" />
        <h1 className="h1" style={{ marginTop: 10 }}>
          About you
        </h1>
        <div className="label" id="who-label">
          Who is signing up?
        </div>
        <div role="radiogroup" aria-labelledby="who-label" className="stack" style={{ gap: 8 }}>
          {WHO.map((w) => (
            <button key={w.key} type="button" role="radio" aria-checked={who === w.key} className="choice" onClick={() => setWho(w.key)}>
              <span style={{ flex: 1 }}>
                <b style={{ fontSize: 15 }}>{w.title}</b>
                <br />
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {w.desc}
                </span>
              </span>
              <span className="dot" aria-hidden="true" />
            </button>
          ))}
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: '4px 0 0' }}>
          <legend className="label" style={{ marginBottom: 8 }}>
            Date of birth
          </legend>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            <div className="field">
              <label htmlFor="dd">Day</label>
              <input id="dd" className="input" inputMode="numeric" autoComplete="bday-day" maxLength={2} placeholder="DD" value={day} onChange={(e) => setDay(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="mm">Month</label>
              <input id="mm" className="input" inputMode="numeric" autoComplete="bday-month" maxLength={2} placeholder="MM" value={month} onChange={(e) => setMonth(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="yy">Year</label>
              <input id="yy" className="input" inputMode="numeric" autoComplete="bday-year" maxLength={4} placeholder="YYYY" value={year} onChange={(e) => setYear(e.target.value)} />
            </div>
          </div>
        </fieldset>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="callout">
          <Icon.lock />
          <span>{current.note}</span>
        </div>
      </div>
      <div className="footer">
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
      </div>
    </form>
  );
}

/** 03b Under 21: go to student sign-up (student sign-up itself arrives in phase 3) */
export function StudentHandoff({ onSignedOut }: { onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);

  async function join() {
    setBusy(true);
    setError(false);
    try {
      await api.joinStudentWaitlist();
      setDone(true);
      onSignedOut();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="screen">
        <div className="body roomy">
          <Brand />
          <h1 className="h1" style={{ marginTop: 40 }}>
            Student sign-up opens soon
          </h1>
          <p className="muted" style={{ lineHeight: 1.55 }}>
            We’ve kept your email so we can tell you when it opens. Everything else you entered has been removed.
          </p>
          <Link to="/" className="btn btn-secondary push">
            Back to the start
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="body roomy">
        <div className="row">
          <Link to="/onboarding/about" className="icon-btn" aria-label="Back">
            <Icon.back />
          </Link>
          <span className="label muted">Age check</span>
        </div>
        <h1 className="h1">You’re signing up as a student</h1>
        <p className="muted" style={{ lineHeight: 1.55, fontSize: 15 }}>
          You’re under 21, so you’ll use the student sign-up: practice for WAEC, NECO, JAMB and BECE, with a daily timed test.
        </p>
        <div className="card">
          <h2 className="h2">What happens next</h2>
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7, fontSize: 14.5 }}>
            <li>Choose your country, exams and subjects</li>
            <li>Add your parent or guardian’s details</li>
            <li>They approve your account by email</li>
          </ol>
        </div>
        <div className="callout">
          <Icon.lock />
          <span>Until your parent approves, we only keep the details you enter on these screens.</span>
        </div>
        {error && (
          <p className="error" role="alert">
            That didn’t work. Please try again.
          </p>
        )}
        <div className="stack push" style={{ gap: 8 }}>
          <button className="btn btn-primary" onClick={join} disabled={busy}>
            Continue to student sign-up
          </button>
          <Link to="/onboarding/about" className="link-btn">
            I entered the wrong date
          </Link>
        </div>
      </div>
    </div>
  );
}

export function TooYoung() {
  return (
    <div className="screen">
      <div className="body roomy">
        <Brand />
        <h1 className="h1" style={{ marginTop: 40 }}>
          linkedIt is for ages 13 and up
        </h1>
        <p className="muted" style={{ lineHeight: 1.55 }}>
          We haven’t kept any of your details. Ask a parent or teacher about other ways to practise.
        </p>
        <Link to="/" className="btn btn-secondary push">
          Back to the start
        </Link>
      </div>
    </div>
  );
}

/** 04 Set up */
export function Setup({ onDone }: { onDone: () => Promise<void> }) {
  const subjects = useLoad(() => api.subjects());
  const [chosen, setChosen] = useState<string[]>([]);
  const [perDay, setPerDay] = useState(12);
  const [morning, setMorning] = useState(true);
  const [evening, setEvening] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (subjects.status === 'ready' && chosen.length === 0) setChosen(subjects.data.map((s) => s.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjects.status]);

  const toggle = (s: Subject) => setChosen((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id]));

  async function start() {
    if (chosen.length === 0) return setError('Choose at least one subject.');
    setBusy(true);
    setError(null);
    try {
      await api.setup({
        subjectIds: chosen,
        questionsPerDay: perDay,
        morningReminder: morning,
        eveningNudge: evening,
        timeZone: localTimeZone(),
        // Keep the look this device already has.
        ...currentAppearance(),
      });
      await onDone();
      navigate('/today', { replace: true });
    } catch {
      setError('We couldn’t save that. Please try again.');
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <div className="body roomy">
        <StepHeader step={2} of={2} back="/onboarding/about" />
        <h1 className="h1" style={{ fontSize: 28, marginTop: 12 }}>
          What do you want to learn?
        </h1>
        <div className="stack">
          {subjects.status === 'loading' && <p className="muted">Loading subjects…</p>}
          {subjects.status === 'error' && <p className="error">Couldn’t load subjects.</p>}
          {subjects.status === 'ready' &&
            subjects.data.map((s, i) => (
              <button key={s.id} type="button" className="choice" aria-pressed={chosen.includes(s.id)} onClick={() => toggle(s)}>
                <span className="swatch" style={{ background: subjectColour(i) }} aria-hidden="true" />
                <span style={{ flex: 1 }}>
                  <b style={{ fontSize: 15 }}>{s.name}</b>
                  <br />
                  <span className="muted" style={{ fontSize: 13 }}>
                    {s.blurb}
                  </span>
                </span>
                <span className="tick" aria-hidden="true" />
              </button>
            ))}
        </div>
        <div className="list">
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div className="title">Questions per day</div>
              <div className="small muted">Timed: one minute per question</div>
            </div>
            <Stepper label="Questions per day" value={perDay} min={3} max={30} onChange={setPerDay} />
          </div>
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div className="title">Morning reminder</div>
              <div className="small muted">7:00 am, by email</div>
            </div>
            <Switch label="Morning reminder" checked={morning} onChange={setMorning} />
          </div>
          <div className="list-row">
            <div style={{ flex: 1 }}>
              <div className="title">Evening nudge</div>
              <div className="small muted">7:00 pm, only if you haven’t done the quiz</div>
            </div>
            <Switch label="Evening nudge" checked={evening} onChange={setEvening} />
          </div>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-accent push" onClick={start} disabled={busy || subjects.status !== 'ready'}>
          {busy ? 'Saving…' : 'Start my first quiz'}
        </button>
      </div>
    </div>
  );
}
