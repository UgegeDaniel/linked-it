import {
  ACTIVE_EXAMS_BY_COUNTRY,
  DAILY_SIZES,
  describeTestDays,
  EXAM_SUBJECTS,
  MAX_FOCUS,
  normaliseTutorCode,
  splitWeighted,
  TUTOR_CODE_LENGTH,
  type EmailSchedule,
} from '@linkedit/core';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ratingClass, RATING_LABEL } from '../rating-text';
import { ResultsAndPassMarks } from '../SubjectResults';
import {
  api,
  ApiError,
  localTimeZone,
  type ChangeRequest,
  type Me,
  type StudentTutor,
  type TestChange,
  type TestDays,
  type TestSetup,
  type TestSubject,
  type TutorStudent,
} from '../api';
import { Link, navigate } from '../router';
import { currentAppearance } from '../theme';
import { Avatar, Brand, Failed, firstName, Icon, Loading, TabBar } from '../ui';
import { testDaysAllowed } from '../schedule-text';
import { EmailTimesEditor, TestDaysPicker } from '../Schedule';
import { useLoad } from '../useLoad';

// Tutors (T1 to T3), the student's tutor and change requests (S9, S10), and the parent's change (P3).

const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dayMonth = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** The About screen keeps the date of birth here for tutor sign-up, so it isn't put in the address. */
export const TUTOR_DOB_KEY = 'linkedit-tutor-dob';

/** "60 questions in 60 minutes, 12 each from English, Maths…", or with the counts when they differ. */
export function describeSetup(setup: Pick<TestSetup, 'questionsPerDay' | 'split' | 'testDays'>): string {
  const counts = new Set(setup.split.map((s) => s.count));
  const parts =
    counts.size === 1 && setup.split.length > 0
      ? `${setup.split[0]!.count} each from ${and(setup.split.map((s) => s.shortName))}`
      : and(setup.split.map((s) => `${s.count} ${s.shortName}`));
  return `${setup.questionsPerDay} questions in ${setup.questionsPerDay} minutes${parts ? `, ${parts}` : ''}${setup.testDays === 'every' ? '' : `, on ${describeTestDays(setup.testDays)}`}`;
}

/** The set-up a change would make, worked out here as the server does, to show before it is sent. */
function preview(subjects: TestSubject[], change: TestChange): TestSetup {
  const name = new Map(subjects.map((s) => [s.id, s.shortName]));
  const split = splitWeighted(
    change.questionsPerDay,
    subjects.map((s) => s.id),
    change.focusSubjectIds,
  ).map((s) => ({ ...s, shortName: name.get(s.subjectId) ?? s.subjectId }));
  return { ...change, split };
}

const changeOf = (s: TestSetup): TestChange => ({ questionsPerDay: s.questionsPerDay, focusSubjectIds: s.focusSubjectIds, testDays: s.testDays });

const ERRORS: Record<string, string> = {
  parent_choice_stands: 'A parent changed this test in the last 7 days, and their choice stands until then.',
  bad_change: 'That change isn’t one of the choices. Check the number of questions and subjects.',
  too_many_requests: 'That’s enough changes for today. Try again tomorrow.',
  already_decided: 'Someone already answered this request.',
  too_few_test_days: 'Choose more test days: there’s a minimum each week.',
  student_sets_own: 'Students of 18 or over set their own email times.',
  no_tutor: 'No tutor has that code. Check it with your tutor.',
  too_young_to_tutor: 'Tutors must be 18 or over.',
  awaiting_approval: 'A parent was already asked to approve this account as a student’s, so it can’t become a tutor account.',
  unknown_subject: 'Choose subjects and exams from the lists.',
};
const errorText = (err: unknown, fallback = 'That didn’t work. Check your connection and try again.') =>
  (err instanceof ApiError && ERRORS[err.code]) || fallback;

// --- Shared pieces ---

function BackHeader({ to, label }: { to: string; label: string }) {
  return (
    <div className="row">
      <Link to={to} className="icon-btn" aria-label={`Back to ${label.toLowerCase()}`}>
        <Icon.back />
      </Link>
      <span className="label muted">{label}</span>
    </div>
  );
}

function Now({ setup, label = 'Now:' }: { setup: TestSetup; label?: string }) {
  return (
    <div className="note-box">
      <b>{label}</b> {describeSetup(setup)}
    </div>
  );
}

/** Questions a day, subjects for more practice and (for tutors and parents) the days with a test, `days` being the fewest allowed. */
function TestPicker({ subjects, value, onChange, days }: { subjects: TestSubject[]; value: TestChange; onChange: (c: TestChange) => void; days?: number }) {
  const toggle = (id: string) => {
    const on = value.focusSubjectIds.includes(id);
    if (!on && value.focusSubjectIds.length >= MAX_FOCUS) return;
    onChange({ ...value, focusSubjectIds: on ? value.focusSubjectIds.filter((x) => x !== id) : [...value.focusSubjectIds, id] });
  };
  return (
    <>
      <h2 className="label" id="size-label">
        Questions a day
      </h2>
      <div className="size-grid" role="radiogroup" aria-labelledby="size-label">
        {DAILY_SIZES.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value.questionsPerDay === n}
            className="size-btn"
            onClick={() => onChange({ ...value, questionsPerDay: n })}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Time: {value.questionsPerDay} minutes (one minute per question)
      </p>
      <h2 className="label" id="focus-label">
        More practice in{' '}
        <span className="muted" style={{ fontWeight: 500 }}>
          (up to {MAX_FOCUS})
        </span>
      </h2>
      <div className="chips" role="group" aria-labelledby="focus-label">
        {subjects.map((s) => {
          const on = value.focusSubjectIds.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              className="chip"
              aria-pressed={on}
              aria-disabled={!on && value.focusSubjectIds.length >= MAX_FOCUS}
              onClick={() => toggle(s.id)}
            >
              {s.shortName}
            </button>
          );
        })}
      </div>
      {days !== undefined && (
        <>
          <h2 className="label" id="test-days-label">
            Test days
          </h2>
          <TestDaysPicker value={value.testDays} min={days} onChange={(testDays) => onChange({ ...value, testDays })} />
        </>
      )}
    </>
  );
}

function SplitCard({ setup }: { setup: TestSetup }) {
  return (
    <div className="card tight" style={{ gap: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>
        Resulting test: {setup.questionsPerDay} questions in {setup.questionsPerDay} minutes
        {setup.testDays === 'every' ? '' : `, ${describeTestDays(setup.testDays)}`}
      </div>
      {setup.split.map((p) => (
        <div key={p.subjectId} className="row" style={{ justifyContent: 'space-between', padding: '4px 0', fontSize: 13.5 }}>
          <span>{p.shortName}</span>
          <b>{p.count}</b>
        </div>
      ))}
    </div>
  );
}

function Status({ children, tone = 'ok' }: { children: ReactNode; tone?: 'ok' | 'error' }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={tone === 'error' ? 'error' : 'status-box'}>
      {children}
    </div>
  );
}

function requestWords(r: ChangeRequest) {
  const focus = r.focus.length ? `, more ${and(r.focus.map((f) => f.shortName))}` : '';
  return `${r.questionsPerDay} questions a day${focus}`;
}

// --- T1: tutor sign-up ---

export function TutorSignup({ me, onDone }: { me: Me; onDone: () => Promise<void> }) {
  const dob = sessionStorage.getItem(TUTOR_DOB_KEY);
  const [fullName, setFullName] = useState(me.name);
  const [phone, setPhone] = useState('');
  const [subjectIds, setSubjectIds] = useState<string[]>([]);
  const [examIds, setExamIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Opened without coming from About (a refresh in another tab): ask for the date of birth again.
  useEffect(() => {
    if (!dob) navigate('/onboarding/about', { replace: true });
  }, [dob]);
  if (!dob) return null;
  const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 3) return setError('Enter your full name, as students know you.');
    if (!subjectIds.length || !examIds.length) return setError('Choose at least one subject and one exam.');
    setBusy(true);
    try {
      await api.tutorSignup({
        dateOfBirth: dob!,
        timeZone: localTimeZone(),
        fullName: fullName.trim(),
        phone: phone.trim(),
        subjectIds,
        examIds,
        ...currentAppearance(),
      });
      sessionStorage.removeItem(TUTOR_DOB_KEY);
      await onDone();
      navigate('/students', { replace: true });
    } catch (err) {
      setError(errorText(err, 'We couldn’t create your account. Check your details and try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <form className="body" onSubmit={submit} noValidate>
        <BackHeader to="/onboarding/about" label="I'm a tutor" />
        <h1 className="h1">Tutor sign-up</h1>
        <div className="field">
          <label htmlFor="tutor-name">Full name</label>
          <input id="tutor-name" className="input" autoComplete="name" maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="tutor-email">Email</label>
          <input id="tutor-email" className="input" readOnly value={me.email} />
        </div>
        <div className="field">
          <label htmlFor="tutor-phone">Phone (optional)</label>
          <input id="tutor-phone" className="input" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <h2 className="label" id="teach-label">
          Subjects you teach
        </h2>
        <div className="chips" role="group" aria-labelledby="teach-label">
          {EXAM_SUBJECTS.map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={subjectIds.includes(s.id)} onClick={() => setSubjectIds(flip(subjectIds, s.id))}>
              {s.shortName}
            </button>
          ))}
        </div>
        <h2 className="label" id="exam-label">
          Exams you prepare students for
        </h2>
        <div className="stack" role="group" aria-labelledby="exam-label" style={{ gap: 12 }}>
          {ACTIVE_EXAMS_BY_COUNTRY.map((c) => (
            <div key={c.country} className="stack" style={{ gap: 6 }}>
              <span className="small muted" style={{ fontWeight: 700 }}>
                {c.country}
              </span>
              <div className="chips">
                {c.exams.map((x) => (
                  <button key={x.id} type="button" className="chip" aria-pressed={examIds.includes(x.id)} onClick={() => setExamIds(flip(examIds, x.id))}>
                    {x.shortName}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
          Students add you with a code you’ll find on your Students page. Checking tutors’ IDs comes later; for now your account is ready as soon as you sign
          up.
        </p>
        {error && <Status tone="error">{error}</Status>}
        <button className="btn btn-primary push" disabled={busy}>
          {busy ? 'Creating your account' : 'Create tutor account'}
        </button>
      </form>
    </div>
  );
}

// --- T2: the tutor's students ---

export function TutorHome() {
  const home = useLoad(() => api.tutorHome());
  if (home.status === 'loading') return <Loading />;
  if (home.status === 'error') return <Failed onRetry={home.reload} />;
  const h = home.data;
  const first = h.pending[0];
  return (
    <div className="screen">
      <div className="body">
        <div>
          <h1 className="h1" style={{ fontSize: 26 }}>
            Your students
          </h1>
          <div className="muted" style={{ fontSize: 14, marginTop: 2 }}>
            {h.name}, {h.isDefault ? 'linkedIt’s default tutor' : h.verified ? 'verified tutor' : 'tutor'}
          </div>
        </div>
        {first && (
          <Link to={h.pending.length === 1 ? `/requests/${first.id}` : '/requests'} className="banner">
            <span className="count-badge">{h.pending.length}</span>
            <span style={{ flex: 1 }}>
              <b>{h.pending.length === 1 ? 'Change request waiting' : `${h.pending.length} change requests waiting`}</b>
              <br />
              <span className="banner-note">
                {first.firstName} asked for {requestWords(first)}
              </span>
            </span>
          </Link>
        )}
        {h.students.length === 0 ? (
          <div className="card">
            <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
              {h.isDefault
                ? 'Students who haven’t added their own tutor appear here.'
                : 'No students yet. Give students your tutor code: they enter it in the app under Tutor.'}
            </p>
          </div>
        ) : (
          <div className="card" style={{ padding: '4px 16px 6px', gap: 0 }}>
            {h.students.map((s) => (
              <Link key={s.id} to={`/students/${s.id}`} className="list-row plain-link">
                <Avatar name={s.name} src={s.pictureUrl} size={38} />
                <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4 }}>
                  <b>{s.name}</b> {s.request && <span className="pill warn">Request</span>}{' '}
                  {s.rating && <span className={ratingClass(s.rating)}>{RATING_LABEL[s.rating]}</span>}
                  <br />
                  <span className="muted">{[...s.exams, `${s.week.done} of ${s.week.of} tests this week`].join(', ')}</span>
                </span>
                <b style={{ fontSize: 15 }}>{s.week.average === null ? '–' : `${s.week.average}%`}</b>
              </Link>
            ))}
          </div>
        )}
        {h.code && (
          <div className="card tight row" style={{ gap: 12 }}>
            <span style={{ flex: 1, fontSize: 13, lineHeight: 1.45 }}>
              <b>Your tutor code</b>
              <br />
              <span className="muted">Students enter it in the app under Tutor, Add your own tutor</span>
            </span>
            <span className="tutor-code">{h.code}</span>
          </div>
        )}
      </div>
      <TabBar current="/students" tutor />
    </div>
  );
}

// --- Requests ---

const STATUS_WORDS: Record<ChangeRequest['status'], string> = {
  pending: 'Waiting',
  approved: 'Approved',
  declined: 'Declined',
  auto: 'Applied after 48 hours',
  applied: 'Parent’s change',
  cancelled: 'Withdrawn',
  superseded: 'Replaced',
};

export function TutorRequests() {
  const list = useLoad(() => api.tutorRequests());
  if (list.status === 'loading') return <Loading />;
  if (list.status === 'error') return <Failed onRetry={list.reload} />;
  const { pending, recent } = list.data;
  const row = (r: ChangeRequest) => (
    <Link key={r.id} to={r.status === 'pending' ? `/requests/${r.id}` : `/students/${r.studentId}`} className="list-row plain-link">
      <Avatar name={r.studentName} size={38} />
      <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4 }}>
        <b>{r.from === 'parent' ? `${r.firstName}’s parent` : r.studentName}</b>
        <br />
        <span className="muted">{requestWords(r.applied ? { ...r, questionsPerDay: r.applied.questionsPerDay, focus: r.applied.focus } : r)}</span>
      </span>
      <span className={`pill ${r.status === 'pending' ? 'warn' : 'soft'}`}>{STATUS_WORDS[r.status]}</span>
    </Link>
  );
  return (
    <div className="screen">
      <div className="body">
        <h1 className="h1" style={{ fontSize: 26 }}>
          Change requests
        </h1>
        {pending.length ? (
          <div className="card" style={{ padding: '4px 16px 6px', gap: 0 }}>
            {pending.map(row)}
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            Nothing waiting. Requests you leave for 48 hours apply on their own.
          </p>
        )}
        {recent.length > 0 && (
          <>
            <h2 className="label muted">Recent</h2>
            <div className="card" style={{ padding: '4px 16px 6px', gap: 0 }}>
              {recent.map(row)}
            </div>
          </>
        )}
      </div>
      <TabBar current="/requests" tutor />
    </div>
  );
}

// --- T3: review a change request ---

export function TutorReview({ id }: { id: string }) {
  const data = useLoad(() => api.tutorRequest(id), [id]);
  const [change, setChange] = useState<TestChange | null>(null);
  const [done, setDone] = useState<'approved' | 'declined' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const { request: r, now, subjects, parentChoiceUntil, minTestDays } = data.data;
  const value = change ?? { questionsPerDay: r.questionsPerDay, focusSubjectIds: r.focus.map((f) => f.id), testDays: now.testDays };

  async function decide(decision: 'approve' | 'decline') {
    setBusy(true);
    setError(null);
    try {
      await api.decideRequest(id, decision === 'approve' ? { decision, ...value } : { decision });
      setDone(decision === 'approve' ? 'approved' : 'declined');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const open = r.status === 'pending' && !done;
  return (
    <div className="screen">
      <div className="body" style={{ gap: 10 }}>
        <BackHeader to="/requests" label="Change request" />
        <div className="row" style={{ gap: 12 }}>
          <Avatar name={r.studentName} size={44} />
          <div style={{ fontSize: 13.5, lineHeight: 1.4 }}>
            <b style={{ fontSize: 16 }}>{r.studentName} asks</b>
            {r.reason && (
              <>
                <br />
                <span className="muted">“{r.reason}”</span>
              </>
            )}
          </div>
        </div>
        <div className="note-box">
          <b>Requested:</b> {requestWords(r)}
          <br />
          <b>Now:</b> {describeSetup(now)}
        </div>
        {open && (
          <>
            <TestPicker subjects={subjects} value={value} onChange={setChange} days={minTestDays} />
            <SplitCard setup={preview(subjects, value)} />
          </>
        )}
        {parentChoiceUntil && open && <Status tone="error">{ERRORS.parent_choice_stands} You can decline the request.</Status>}
        {r.autoApplyAt && open && <p className="small muted">If you don’t answer, it applies as asked on {dayMonth(r.autoApplyAt)}.</p>}
        {done === 'approved' && <Status>Approved. {r.firstName}’s next test uses the new set-up.</Status>}
        {done === 'declined' && <Status>Declined. {r.firstName}’s test stays as it is.</Status>}
        {!open && !done && <Status>This request is closed: {STATUS_WORDS[r.status].toLowerCase()}.</Status>}
        {error && <Status tone="error">{error}</Status>}
      </div>
      {open && (
        <div className="action-bar">
          <button type="button" className="btn btn-secondary danger-text" disabled={busy} onClick={() => void decide('decline')}>
            Decline
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={busy || !!parentChoiceUntil || !testDaysAllowed(value.testDays, now.testDays, minTestDays)}
            onClick={() => void decide('approve')}
          >
            Approve
          </button>
        </div>
      )}
      <TabBar current="/requests" tutor />
    </div>
  );
}

// --- A student, for their tutor ---

export function TutorStudentScreen({ id }: { id: string }) {
  const data = useLoad(() => api.tutorStudent(id), [id]);
  const [change, setChange] = useState<TestChange | null>(null);
  const [saved, setSaved] = useState<TestSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const s: TutorStudent = data.data;
  const test = saved ?? s.test;
  const value = change ?? changeOf(test);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      setSaved((await api.setStudentTest(id, value)).test);
      setChange(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const changed = JSON.stringify(value) !== JSON.stringify(changeOf(test));
  return (
    <div className="screen">
      <div className="body">
        <BackHeader to="/students" label="Students" />
        <div className="row" style={{ gap: 12 }}>
          <Avatar name={s.name} src={s.pictureUrl} size={52} />
          <div>
            <h1 className="h1" style={{ fontSize: 22, margin: 0 }}>
              {s.name}
            </h1>
            <div className="muted" style={{ fontSize: 13.5 }}>
              {and(s.exams)}
            </div>
          </div>
        </div>
        <div className="stats three">
          <div className="card tight">
            <b style={{ fontSize: 20 }}>
              {s.week.done} of {s.week.of}
            </b>
            <span className="small muted">Tests this week</span>
          </div>
          <div className="card tight">
            <b style={{ fontSize: 20 }}>{s.week.average === null ? '–' : `${s.week.average}%`}</b>
            <span className="small muted">Average this week</span>
          </div>
        </div>
        {s.request && (
          <Link to={`/requests/${s.request.id}`} className="banner">
            <Icon.inbox />
            <span style={{ flex: 1 }}>
              <b>Change request waiting</b>
              <br />
              <span className="banner-note">Asked for {requestWords(s.request)}</span>
            </span>
          </Link>
        )}
        <h2 className="label muted">Topics they find hard</h2>
        {s.hardTopics.length ? (
          <div className="card" style={{ padding: '4px 16px 6px', gap: 0 }}>
            {s.hardTopics.map((t) => (
              <div key={`${t.subject}/${t.name}`} className="list-row">
                <span style={{ flex: 1, fontSize: 13.5 }}>
                  <b>{t.name}</b>
                  <br />
                  <span className="muted">
                    {t.subject}, {plural(t.answered, 'answer')}
                  </span>
                </span>
                <b>{t.percent}%</b>
              </div>
            ))}
          </div>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>
            Not enough answers yet to tell.
          </p>
        )}
        <ResultsAndPassMarks
          who={firstName(s.name)}
          loadResults={(range) => api.tutorStudentResults(id, range)}
          loadMarks={() => api.tutorPassMarks(id)}
          saveMarks={(change) => api.tutorSetPassMarks(id, change)}
        />
        <h2 className="label muted">Daily test</h2>
        <Now setup={test} />
        {s.parentChoiceUntil ? (
          <Status tone="error">A parent changed this test. Their choice stands until {dayMonth(s.parentChoiceUntil)}.</Status>
        ) : (
          <>
            <TestPicker subjects={s.subjects} value={value} onChange={setChange} days={s.minTestDays} />
            {changed && <SplitCard setup={preview(s.subjects, value)} />}
            {saved && !changed && <Status>Saved. Their next test uses it.</Status>}
            {error && <Status tone="error">{error}</Status>}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !changed || !testDaysAllowed(value.testDays, test.testDays, s.minTestDays)}
              onClick={() => void save()}
            >
              Save the change
            </button>
          </>
        )}
        {s.emailsEditable && <StudentEmails id={id} initial={s.emails} showReport={s.hasParent} />}
      </div>
      <TabBar current="/students" tutor />
    </div>
  );
}

/** The email times of a student under 18, which their tutor sets. */
function StudentEmails({ id, initial, showReport }: { id: string; initial: EmailSchedule; showReport: boolean }) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(value) !== JSON.stringify(saved);

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const { emails } = await api.tutorSetEmails(id, value);
      setSaved(emails);
      setValue(emails);
      setStatus('Saved.');
    } catch (err) {
      setStatus(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="label muted">Email times</h2>
      <EmailTimesEditor value={value} onChange={setValue} showReport={showReport} />
      {status && <Status tone={status === 'Saved.' ? 'ok' : 'error'}>{status}</Status>}
      <button type="button" className="btn btn-primary" disabled={busy || !changed} onClick={() => void save()}>
        Save email times
      </button>
    </>
  );
}

// --- S9: the student's tutor, and asking for a change ---

export function MyTutor() {
  const data = useLoad(() => api.myTutor());
  const [view, setView] = useState<StudentTutor | null>(null);
  const [ask, setAsk] = useState<TestChange | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const v = view ?? data.data;
  const value = ask ?? changeOf(v.test);
  const tutor = v.tutor.isDefault ? v.tutor.name : v.tutor.name.split(' ').slice(0, 2).join(' ');
  const r = v.request;

  async function run(fn: () => Promise<StudentTutor>) {
    setBusy(true);
    setError(null);
    try {
      setView(await fn());
      setAsk(null);
      setReason('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const same = value.questionsPerDay === v.test.questionsPerDay && [...value.focusSubjectIds].sort().join() === [...v.test.focusSubjectIds].sort().join();
  return (
    <div className="screen">
      <div className="body" style={{ gap: 11 }}>
        <span className="label muted">Your tutor</span>
        <Link to="/my-tutor/add" className="card tight row plain-link" style={{ gap: 12 }}>
          <Avatar name={v.tutor.name} size={44} />
          <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4 }}>
            <b>{v.tutor.name}</b>
            <br />
            <span className="muted">{v.tutor.isDefault ? 'linkedIt tutor, your tutor for now' : and(v.tutor.subjects)}</span>
          </span>
          <span className={`pill ${v.tutor.isDefault ? 'warn' : ''}`}>{v.tutor.isDefault ? 'Default' : 'Verified'}</span>
        </Link>
        <h1 className="h1" style={{ fontSize: 27 }}>
          Ask your tutor for a change
        </h1>
        <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
          {tutor} sets your daily test. Say what you’d like and they’ll approve or adjust it. If there’s no answer within 48 hours, your change applies on its
          own.
        </p>
        <Now setup={v.test} />
        {r?.status === 'pending' && (
          <div className="status-box">
            You asked for {requestWords(r)}. Your test stays the same until {tutor} answers
            {r.autoApplyAt ? `, or until ${dayMonth(r.autoApplyAt)}` : ''}.{' '}
            <button type="button" className="link-btn" style={{ padding: 0 }} disabled={busy} onClick={() => void run(() => api.cancelRequest(r.id))}>
              Withdraw it
            </button>
          </div>
        )}
        {r && r.status !== 'pending' && (
          <div className="status-box">
            {r.from === 'parent'
              ? `Your parent changed your test to ${requestWords({ ...r, focus: r.applied?.focus ?? r.focus })}.`
              : r.status === 'declined'
                ? `${tutor} declined your request for ${requestWords(r)}.`
                : r.status === 'superseded'
                  ? 'Your request was replaced by a change from your tutor or parent.'
                  : `Your change is in: ${describeSetup({ ...v.test })}.`}
          </div>
        )}
        {v.parentChoiceUntil ? (
          <p className="small muted">Your parent changed your test recently, so you can ask for another change from {dayMonth(v.parentChoiceUntil)}.</p>
        ) : (
          <>
            <TestPicker subjects={v.subjects} value={value} onChange={setAsk} />
            <div className="field">
              <label htmlFor="why">
                Why? <span style={{ fontWeight: 500 }}>(optional)</span>
              </label>
              <input id="why" className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            {error && <Status tone="error">{error}</Status>}
            <button
              type="button"
              className="btn btn-accent"
              disabled={busy || same}
              onClick={() =>
                void run(() => api.askForChange({ questionsPerDay: value.questionsPerDay, focusSubjectIds: value.focusSubjectIds, reason: reason.trim() }))
              }
            >
              Send request
            </button>
          </>
        )}
      </div>
      <TabBar current="/my-tutor" student />
    </div>
  );
}

// --- S10: add a tutor ---

export function AddTutor() {
  const data = useLoad(() => api.myTutor());
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ code: string; name: string; subjects: string[]; verified: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const v = data.data;

  async function look(typed: string) {
    const c = normaliseTutorCode(typed);
    setCode(c);
    setFound(null);
    setError(null);
    if (c.length !== TUTOR_CODE_LENGTH) return;
    try {
      setFound({ code: c, ...(await api.findTutor(c)) });
    } catch (err) {
      setError(errorText(err, 'Couldn’t check that code. Try again.'));
    }
  }

  async function act(fn: () => Promise<StudentTutor>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      navigate('/my-tutor');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const title = found ? found.name.split(' ').slice(0, 2).join(' ') : '';
  return (
    <div className="screen">
      <div className="body" style={{ gap: 12 }}>
        <BackHeader to="/my-tutor" label="Your tutor" />
        <h1 className="h1" style={{ fontSize: 27 }}>
          {v.tutor.isDefault ? 'Add a tutor' : 'Change your tutor'}
        </h1>
        {v.tutor.isDefault ? (
          <p className="muted" style={{ margin: 0, lineHeight: 1.5 }}>
            Until you add your own tutor, {v.tutor.name} from linkedIt is your tutor. They review your change requests; if there’s no answer within 48 hours,
            your change applies on its own.
          </p>
        ) : (
          <div className="card tight row" style={{ gap: 12 }}>
            <Avatar name={v.tutor.name} size={44} />
            <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.4 }}>
              <b>{v.tutor.name}</b>
              <br />
              <span className="muted">Your tutor now</span>
            </span>
            <button type="button" className="link-btn danger" disabled={busy} onClick={() => void act(() => api.removeTutor())}>
              Remove
            </button>
          </div>
        )}
        <h2 className="label" style={{ marginTop: 2 }}>
          {v.tutor.isDefault ? 'Switch to your own tutor' : 'Add a different tutor'}
        </h2>
        <div className="field">
          <label htmlFor="code">Tutor code</label>
          <input
            id="code"
            className="input code-input"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={8}
            value={code}
            onChange={(e) => void look(e.target.value)}
            aria-describedby="code-help"
          />
          <span id="code-help" className="small muted">
            Your tutor finds this code on their Students page.
          </span>
        </div>
        {found && (
          <>
            <div className="card tight row" style={{ gap: 12 }}>
              <Avatar name={found.name} size={44} />
              <span style={{ flex: 1, fontSize: 13.5, lineHeight: 1.45 }}>
                <b>{found.name}</b>
                <br />
                <span className="muted">{and(found.subjects)}</span>
              </span>
              {found.verified && <span className="pill">Verified</span>}
            </div>
            <h2 className="label">Your tutor will be able to</h2>
            <ul className="plain-list">
              <li>See your test scores and the topics you find hard</li>
              <li>Change your number of questions and subject mix</li>
              <li>Approve or adjust the changes you ask for</li>
            </ul>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
              We’ll let your parent know when a tutor is added. You can remove a tutor at any time.
            </p>
          </>
        )}
        {error && <Status tone="error">{error}</Status>}
      </div>
      {found && (
        <div className="action-bar">
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={busy} onClick={() => void act(() => api.addTutor(found.code))}>
            Add {title} as my tutor
          </button>
        </div>
      )}
    </div>
  );
}

// --- P3: the parent's change. No sign-in: the link is the permission. ---

export function ParentChange({ token }: { token: string }) {
  const data = useLoad(() => api.parentPage(token), [token]);
  const [change, setChange] = useState<TestChange | null>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState<TestSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') {
    const expired = data.error instanceof ApiError && data.error.status === 410;
    const gone = data.error instanceof ApiError && data.error.status === 404;
    if (!expired && !gone) return <Failed onRetry={data.reload} />;
    return (
      <ParentFrame title={expired ? 'This link has expired' : 'This link no longer works'}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          {expired
            ? 'Links to change the test last 8 days. Use the link in your latest email from linkedIt.'
            : 'Use the link in your latest email from linkedIt.'}
        </p>
      </ParentFrame>
    );
  }
  const p = data.data;
  const value = change ?? changeOf(p.test);
  const tutor = p.tutorName;

  async function apply() {
    setBusy(true);
    setError(null);
    try {
      setDone(
        (
          await api.parentChange(token, {
            questionsPerDay: value.questionsPerDay,
            focusSubjectIds: value.focusSubjectIds,
            testDays: value.testDays,
            note: note.trim(),
          })
        ).test,
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <ParentFrame title="Change applied">
        <Now setup={done} label={`${p.firstName}’s test from the next one:`} />
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          We’ve told {tutor}, {p.firstName}’s tutor. Your choice stands for 7 days.
        </p>
      </ParentFrame>
    );

  return (
    <ParentFrame title={`Change ${p.firstName}’s daily test`}>
      <Now setup={p.test} />
      <TestPicker subjects={p.subjects} value={value} onChange={setChange} days={p.minTestDays} />
      <div className="field">
        <label htmlFor="note">
          Note for the tutor <span style={{ fontWeight: 500 }}>(optional)</span>
        </label>
        <input id="note" className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="note-box tint">
        Your change applies from {p.firstName}’s next test. {tutor}, {p.firstName}’s tutor, is told about it and can suggest something different, but your
        choice stands.
      </div>
      {error && <Status tone="error">{error}</Status>}
      <button type="button" className="btn btn-accent push" disabled={busy || !testDaysAllowed(value.testDays, p.test.testDays, p.minTestDays)} onClick={() => void apply()}>
        Apply the change
      </button>
    </ParentFrame>
  );
}

function ParentFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="screen">
      <div className="body roomy" style={{ gap: 11 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Brand />
          <span className="small muted">No sign-in needed</span>
        </div>
        <h1 className="h1" style={{ marginTop: 8, fontSize: 27 }}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
