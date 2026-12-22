import { useState, type FormEvent } from 'react';
import { filterUsers, PEOPLE_FILTERS, type PeopleFilter } from '../admin-filters';
import {
  api,
  ApiError,
  type AdminEdit,
  type AdminEmailKind,
  type AdminTestRow,
  type AdminUser,
  type AdminUserType,
  type Progress,
  type StudentHistory,
  type Subject,
} from '../api';
import { Link, navigate } from '../router';
import { Avatar, Failed, firstName, Icon, Loading, Stepper, Switch, TabBar, useConfirm } from '../ui';
import { ratingClass, RATING_LABEL } from '../rating-text';
import { PassMarksEditor, SubjectResults } from '../SubjectResults';
import { EmailTimesEditor, TestDaysPicker } from '../Schedule';
import { testDaysAllowed } from '../schedule-text';
import { useLoad } from '../useLoad';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not yet');
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'medium' }) : 'Not yet');
/** A date of birth, 'YYYY-MM-DD', as "12 Mar 1994", read as a calendar date with no time zone shift. */
const birthday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
const where = (device: string | null, place: string | null) => [device, place].filter(Boolean).join(' · ');

const TYPE_LABEL: Record<AdminUserType, string> = {
  adult: 'Adult',
  student: 'Student',
  tutor: 'Tutor',
  admin: 'Admin',
  'not set up': 'Not set up',
};

const ERRORS: Record<string, string> = {
  cannot_change_self: 'You can’t change your own admin access or delete your own account here.',
  not_for_students: 'Only adults and tutors can be admins.',
  unusable_account: 'Taking admin away would leave this account unable to use the app.',
  age_group_change: 'That date of birth would move them into another age group. Delete the account and let them sign up again instead.',
  invalid_date: 'That isn’t a real date.',
  adults_only: 'A student’s daily test is changed from their tutor screen.',
  students_only: 'Only students have a first name and parent’s email here.',
  unknown_subjects: 'One of those subjects no longer exists.',
  too_few_test_days: 'That’s fewer test days than the minimum. Lower the minimum on the Admin page first.',
  bad_test_days: 'Those aren’t days of the week.',
  no_settings: 'This account hasn’t finished sign-up, so it has no test or email times yet.',
  not_found: 'This account no longer exists.',
  not_an_admin: 'Only admins can see this.',
};

function errorText(err: unknown): string {
  return (err instanceof ApiError && ERRORS[err.code]) || 'Something went wrong. Please try again.';
}

function Header({ back, label, title }: { back?: string; label?: string; title: string }) {
  return (
    <>
      {back && (
        <div className="row">
          <Link to={back} className="icon-btn" aria-label={`Back to ${label!.toLowerCase()}`}>
            <Icon.back />
          </Link>
          <span className="label muted">{label}</span>
        </div>
      )}
      <h1 className="h1">{title}</h1>
    </>
  );
}

/** A number on a card. Given `to`, the card opens the list behind the number. */
function Stat({ value, label, to }: { value: string | number; label: string; to?: string }) {
  if (!to) {
    return (
      <div className="card tight">
        <b style={{ fontSize: 20 }}>{value}</b>
        <span className="small muted">{label}</span>
      </div>
    );
  }
  return (
    <Link to={to} className="card tight stat-link" aria-label={`${label}: ${value}. Show them`}>
      <b style={{ fontSize: 20 }}>{value}</b>
      <span className="small muted stat-more">
        {label}
        <span aria-hidden="true">›</span>
      </span>
    </Link>
  );
}

const FILTER_OF_TYPE: Record<AdminUserType, PeopleFilter> = { adult: 'adult', student: 'student', tutor: 'tutor', admin: 'admin', 'not set up': 'not-set-up' };
const KIND_LABEL: Record<AdminTestRow['kind'], string> = { daily: 'Daily', extra: 'Extra', practice: 'Practice' };
const EMAIL_LABEL: Record<AdminEmailKind, string> = { report: 'Weekly reports', morning: 'Morning reminders', evening: 'Evening nudges' };
/** A learner's calendar day, 'YYYY-MM-DD', as "Wed 16 Dec 2026". */
const calendarDay = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** One finished test in a list; it opens the test. `withName` shows whose it is. */
function TestRow({ t, withName }: { t: AdminTestRow; withName: boolean }) {
  const subjects = t.subjects.length <= 3 ? t.subjects.join(', ') : `${t.subjects.length} subjects`;
  return (
    <Link to={`/admin/test/${t.id}`} className="card admin-user admin-test">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        {withName && <b>{t.name}</b>}
        <span className={withName ? 'small' : ''} style={withName ? undefined : { fontWeight: 700 }}>
          {calendarDay(t.forDate)} · {KIND_LABEL[t.kind]}
        </span>
        <span className="small muted">
          {t.total} questions{subjects ? `, ${subjects}` : ''} · {t.minutes} min
        </span>
      </div>
      <span className="score">{t.percent}%</span>
    </Link>
  );
}

/** Sends the scheduled emails that are due right now, as the live server's timer does every 5 minutes. */
function SendDueEmails() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setResult(null);
    try {
      const { sent, failed } = await api.runDueEmails();
      setResult(
        sent || failed ? `Sent ${sent}${failed ? `, ${failed} failed` : ''}. The counts above update when you reopen this page.` : 'Nothing is due right now.',
      );
    } catch (err) {
      setResult(err instanceof ApiError && err.status === 503 ? 'Email isn’t set up on this server.' : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void send()}>
        {busy ? 'Sending…' : 'Send due emails now'}
      </button>
      <span className="small muted">{result ?? 'Each email goes out at the time set for that person, in their time zone. Sends anything due now.'}</span>
    </div>
  );
}

/** The app at a glance: who has signed up, who uses it and how tests are going. */
export function AdminOverviewScreen() {
  const data = useLoad(() => api.adminOverview());
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const o = data.data;
  return (
    <div className="screen">
      <div className="body">
        <Header title="Admin" />
        <h2 className="label">People</h2>
        <div className="stats">
          {(Object.keys(TYPE_LABEL) as AdminUserType[]).map((t) => (
            <Stat key={t} value={o.users[t]} label={`${TYPE_LABEL[t]}${t === 'not set up' ? '' : 's'}`} to={`/admin/people/${FILTER_OF_TYPE[t]}`} />
          ))}
          <Stat value={o.signUps7d} label="Signed up, last 7 days" to="/admin/people/new" />
        </div>
        <h2 className="label">Use</h2>
        <div className="stats">
          <Stat value={o.activeToday} label="Active today" to="/admin/people/active-today" />
          <Stat value={o.active7d} label="Active, last 7 days" to="/admin/people/active-7d" />
          <Stat value={o.tests7d} label="Tests, last 7 days" to="/admin/tests/week" />
          <Stat value={o.testsAll} label="Tests, all time" to="/admin/tests/all" />
          <Stat value={o.averageScore7d === null ? '–' : `${o.averageScore7d}%`} label="Average score, last 7 days" to="/admin/tests/week" />
        </div>
        <h2 className="label">Emails, last 7 days</h2>
        <div className="stats three">
          {(['report', 'morning', 'evening'] as const).map((k) => (
            <Stat key={k} value={o.emails7d[k]} label={EMAIL_LABEL[k]} to={`/admin/emails/${k}`} />
          ))}
        </div>
        <SendDueEmails />
        <MinTestDays />
        <DefaultPassMark />
        <Link to="/admin/users" className="btn btn-primary">
          See all users
        </Link>
      </div>
      <TabBar current="/admin" tutor />
    </div>
  );
}

/** Every account, newest first, with when and where they last signed in; or the ones an overview card counted. */
export function AdminUsersScreen({ filter = null }: { filter?: PeopleFilter | null }) {
  const data = useLoad(() => api.adminUsers());
  const [query, setQuery] = useState('');
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const inFilter = filterUsers(data.data.users, filter, '');
  const users = filterUsers(data.data.users, filter, query);
  return (
    <div className="screen">
      <div className="body">
        <Header back="/admin" label="Admin" title={filter ? PEOPLE_FILTERS[filter].label : 'Users'} />
        {filter && (
          <Link to="/admin/users" className="chip filter-chip" aria-pressed="true" aria-label={`Showing ${PEOPLE_FILTERS[filter].label}. Show everyone`}>
            {PEOPLE_FILTERS[filter].label}
            <span aria-hidden="true">×</span>
          </Link>
        )}
        <div className="field">
          <label htmlFor="user-search">Search by name or email</label>
          <input id="user-search" className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        <p className="small muted" role="status">
          {users.length} of {inFilter.length}
        </p>
        {users.map((u) => (
          <Link key={u.id} to={`/admin/users/${u.id}`} className="card admin-user">
            <div className="row" style={{ gap: 8, justifyContent: 'space-between' }}>
              <b>{u.name}</b>
              <span className="pill">{TYPE_LABEL[u.type]}</span>
            </div>
            <span className="small muted">{u.email}</span>
            <span className="small">
              Signed up {day(u.createdAt)} · {u.testsTaken} {u.testsTaken === 1 ? 'test' : 'tests'}
              {u.rating && (
                <>
                  {' '}
                  <span className={ratingClass(u.rating)}>{RATING_LABEL[u.rating]}</span>
                </>
              )}
            </span>
            <span className="small">
              Last sign-in: {when(u.lastSignInAt)}. Last active: {when(u.lastSeenAt)}
            </span>
            {u.lastDevice && <span className="small muted">{where(u.lastDevice, u.lastPlace)}</span>}
          </Link>
        ))}
      </div>
      <TabBar current="/admin" tutor />
    </div>
  );
}

/** One account: details, progress, sign-ins, and the admin's edit and delete. */
export function AdminUserScreen({ id }: { id: string }) {
  const data = useLoad(() => Promise.all([api.adminUser(id), api.subjects()]), [id]);
  const [saved, setSaved] = useState<AdminUser | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const [loaded, subjects] = data.data;
  const u = saved ?? loaded;
  return (
    <div className="screen">
      <div className="body">
        <Header back="/admin/users" label="Users" title={u.name} />
        <Details u={u} />
        <ProgressSummary progress={u.progress} />
        {u.type === 'student' && u.student && (
          <>
            <h2 className="label">Results by subject</h2>
            <SubjectResults load={(range) => api.adminUserResults(u.id, range)} who={firstName(u.name)} />
            <h2 className="label">Pass marks</h2>
            <PassMarksEditor load={() => api.adminPassMarks(u.id)} save={(change) => api.adminSetPassMarks(u.id, change)} />
          </>
        )}
        <UserTests tests={u.tests} />
        <SignIns u={u} />
        {u.testDays !== null && u.emails && (
          <ScheduleForm
            key={`schedule-${JSON.stringify([u.testDays, u.emails])}`}
            u={u}
            onSaved={(next) => {
              setSaved(next);
              setJustSaved(false);
            }}
          />
        )}
        <EditForm
          key={JSON.stringify(u)}
          u={u}
          subjects={subjects}
          justSaved={justSaved}
          onSaved={(next) => {
            setSaved(next);
            setJustSaved(true);
          }}
        />
        {!u.isSelf && <DeleteAccount u={u} />}
      </div>
      <TabBar current="/admin" tutor />
    </div>
  );
}

/** Someone's test days and email times. Anyone's can be set here, children's included. */
function ScheduleForm({ u, onSaved }: { u: AdminUser; onSaved: (u: AdminUser) => void }) {
  const [testDays, setTestDays] = useState(u.testDays!);
  const [emails, setEmails] = useState(u.emails!);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const changed = testDays !== u.testDays || JSON.stringify(emails) !== JSON.stringify(u.emails);
  const showReport = Boolean(u.student?.parentEmail && u.student.approved);

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const body: AdminEdit = {};
      if (testDays !== u.testDays) body.testDays = testDays;
      if (JSON.stringify(emails) !== JSON.stringify(u.emails)) body.emails = emails;
      onSaved(await api.adminEditUser(u.id, body));
    } catch (err) {
      setStatus(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2 className="label" id="test-days-label">
        Test days
      </h2>
      <TestDaysPicker value={testDays} min={u.minTestDays} onChange={setTestDays} />
      <h2 className="label">Email times</h2>
      <EmailTimesEditor value={emails} onChange={setEmails} showReport={showReport} />
      {status && (
        <p className="small" role="alert" style={{ margin: 0, color: 'var(--warn-ink)' }}>
          {status}
        </p>
      )}
      <button
        type="button"
        className="btn btn-outline"
        disabled={busy || !changed || !testDaysAllowed(testDays, u.testDays!, u.minTestDays)}
        onClick={() => void save()}
      >
        {busy ? 'Saving…' : 'Save test days and email times'}
      </button>
    </>
  );
}

/** The fewest test days a week anyone may choose. */
function MinTestDays() {
  const data = useLoad(() => api.adminConfig());
  const [value, setValue] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  if (data.status !== 'ready') return null;
  const n = value ?? data.data.minTestDays;

  async function change(next: number) {
    setValue(next);
    setStatus(null);
    try {
      await api.adminSetConfig({ minTestDays: next });
      setStatus('Saved. Applies the next time anyone changes their test days.');
    } catch {
      setValue(null);
      setStatus('Couldn’t save that. Try again.');
    }
  }

  return (
    <>
      <h2 className="label">Test days</h2>
      <div className="list">
        <div className="list-row">
          <div style={{ flex: 1 }}>
            <div className="title">Fewest test days a week</div>
            <div className="small muted">At most {7 - n} rest days</div>
          </div>
          <Stepper label="Fewest test days a week" value={n} min={1} max={7} onChange={(next) => void change(next)} />
        </div>
      </div>
      {status && <span className="small muted">{status}</span>}
    </>
  );
}

/** The pass mark for every student without one of their own. */
function DefaultPassMark() {
  const data = useLoad(() => api.adminConfig());
  const [value, setValue] = useState<number | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  if (data.status !== 'ready') return null;
  const n = value ?? data.data.passMark;

  async function change(next: number) {
    setValue(next);
    setStatus(null);
    try {
      await api.adminSetConfig({ passMark: next });
      setStatus('Saved. Students without their own pass mark are rated against it now.');
    } catch {
      setValue(null);
      setStatus('Couldn’t save that. Try again.');
    }
  }

  return (
    <>
      <h2 className="label">Pass mark</h2>
      <div className="list">
        <div className="list-row">
          <div style={{ flex: 1 }}>
            <div className="title">Default pass mark</div>
            <div className="small muted">{n}%, unless a tutor or admin sets one for the student</div>
          </div>
          <Stepper label="Default pass mark" value={n} min={1} max={100} step={5} onChange={(next) => void change(next)} />
        </div>
      </div>
      {status && <span className="small muted">{status}</span>}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
      <span className="small muted">{label}</span>
      <span className="small" style={{ textAlign: 'right', fontWeight: 700 }}>
        {value}
      </span>
    </div>
  );
}

function Details({ u }: { u: AdminUser }) {
  const s = u.student;
  return (
    <section className="card" aria-label="Details">
      <div className="row" style={{ gap: 12 }}>
        <Avatar name={u.name} size={44} />
        <div style={{ minWidth: 0 }}>
          <b>{u.email}</b>
          <div>
            <span className="pill">{TYPE_LABEL[u.type]}</span>
          </div>
        </div>
      </div>
      <Row label="Date of birth" value={u.dateOfBirth ? birthday(u.dateOfBirth) : 'Not given'} />
      <Row label="Signed up" value={when(u.createdAt)} />
      <Row label="Finished sign-up" value={when(u.onboardedAt)} />
      <Row label="Last sign-in" value={when(u.lastSignInAt)} />
      <Row label="Last active" value={when(u.lastSeenAt)} />
      {s && (
        <>
          <Row label="First name" value={s.firstName} />
          <Row label="Parent’s email" value={s.parentEmail ?? 'None'} />
          <Row label="Parent approval" value={!s.consentNeeded ? 'Not needed' : s.approved ? 'Approved' : 'Waiting'} />
          <Row label="Exams" value={s.exams.join(', ') || 'None'} />
          <Row label="Tutor" value={s.tutorName} />
        </>
      )}
      {u.type === 'tutor' && !u.hasTutorRow && <p className="small muted">No tutor sign-up yet, so they have no code.</p>}
    </section>
  );
}

function ProgressSummary({ progress }: { progress: AdminUser['progress'] }) {
  if (!progress) return null;
  const tiles =
    'testsThisMonth' in progress
      ? [
          [(progress as StudentHistory).testsThisMonth, `Tests in ${(progress as StudentHistory).month}`],
          [(progress as StudentHistory).average === null ? '–' : `${(progress as StudentHistory).average}%`, 'Average score'],
          [(progress as StudentHistory).extrasThisMonth, 'Extra tests'],
        ]
      : [
          [(progress as Progress).quizzesDone, 'Quizzes done'],
          [(progress as Progress).accuracy === null ? '–' : `${(progress as Progress).accuracy}%`, 'Accuracy'],
          [(progress as Progress).streak, 'Day streak'],
          [(progress as Progress).projectsHandedIn, 'Projects handed in'],
        ];
  return (
    <section aria-label="Progress" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2 className="label">Progress</h2>
      <div className="stats">
        {tiles.map(([value, label]) => (
          <Stat key={String(label)} value={value!} label={String(label)} />
        ))}
      </div>
    </section>
  );
}

function SignIns({ u }: { u: AdminUser }) {
  return (
    <section aria-label="Sign-ins" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2 className="label">Sign-ins</h2>
      {u.signIns.length === 0 ? (
        <p className="small muted">None recorded yet.</p>
      ) : (
        <ul className="card admin-signins">
          {u.signIns.map((s) => (
            <li key={s.at}>
              <b className="small">{when(s.at)}</b>
              <span className="small muted">{where(s.device, s.place)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function EditForm({ u, subjects, justSaved, onSaved }: { u: AdminUser; subjects: Subject[]; justSaved: boolean; onSaved: (u: AdminUser) => void }) {
  const adult = u.ageBand === 'adult' && u.settings !== null;
  const [admin, setAdmin] = useState(u.role === 'admin');
  const [name, setName] = useState(u.name);
  const [dob, setDob] = useState(u.dateOfBirth ?? '');
  const [firstName, setFirstName] = useState(u.student?.firstName ?? '');
  const [parentEmail, setParentEmail] = useState(u.student?.parentEmail ?? '');
  const [perDay, setPerDay] = useState(u.settings?.questionsPerDay ?? 3);
  const [picked, setPicked] = useState<string[]>(u.settings?.subjectIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const body: AdminEdit = {};
  if (admin !== (u.role === 'admin')) body.admin = admin;
  if (name.trim() !== u.name) body.name = name.trim();
  if (dob && dob !== u.dateOfBirth) body.dateOfBirth = dob;
  if (u.student && firstName.trim() !== u.student.firstName) body.firstName = firstName.trim();
  if (u.student && parentEmail.trim() && parentEmail.trim() !== u.student.parentEmail) body.parentEmail = parentEmail.trim();
  if (adult && perDay !== u.settings!.questionsPerDay) body.questionsPerDay = perDay;
  if (adult && JSON.stringify([...picked].sort()) !== JSON.stringify([...u.settings!.subjectIds].sort())) body.subjectIds = picked;
  const changed = Object.keys(body).length > 0;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!changed) return;
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.adminEditUser(u.id, body));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" aria-label="Edit" onSubmit={save} style={{ gap: 12 }}>
      <h2 className="label">Edit</h2>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span>Admin</span>
        {u.isSelf ? <span className="small muted">You can’t change your own access.</span> : <Switch checked={admin} onChange={setAdmin} label="Admin" />}
      </div>
      <div className="field">
        <label htmlFor="admin-name">Name</label>
        <input id="admin-name" className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required />
      </div>
      {u.dateOfBirth !== null || u.type === 'tutor' ? (
        <div className="field">
          <label htmlFor="admin-dob">Date of birth</label>
          <input id="admin-dob" className="input" type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </div>
      ) : null}
      {u.student && (
        <>
          <div className="field">
            <label htmlFor="admin-first">First name (used in emails to the parent)</label>
            <input id="admin-first" className="input" value={firstName} maxLength={40} onChange={(e) => setFirstName(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="admin-parent">Parent’s email</label>
            <input id="admin-parent" className="input" type="email" value={parentEmail} onChange={(e) => setParentEmail(e.target.value)} />
            {u.student.waitingForApproval && (
              <span className="small muted">Changing it cancels the approval link already sent. They can send a new one from their waiting screen.</span>
            )}
          </div>
          {u.student.tutorIsDefault && u.onboardedAt ? (
            <Link to={`/students/${u.id}`} className="link-btn">
              Change their daily test
            </Link>
          ) : !u.onboardedAt ? (
            <p className="small muted">Their daily test can be changed once they finish sign-up.</p>
          ) : (
            <p className="small muted">Their tutor, {u.student.tutorName}, sets their daily test.</p>
          )}
        </>
      )}
      {adult && (
        <>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span>Questions a day</span>
            <Stepper value={perDay} min={3} max={30} onChange={setPerDay} label="Questions a day" />
          </div>
          <fieldset className="admin-subjects">
            <legend className="small muted">Subjects</legend>
            {subjects.map((s) => (
              <label key={s.id} className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={picked.includes(s.id)}
                  onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))}
                />
                {s.name}
              </label>
            ))}
          </fieldset>
        </>
      )}
      <p className="small error" role="alert" style={{ margin: 0 }}>
        {error}
      </p>
      {justSaved && !changed && (
        <p className="small muted" role="status" style={{ margin: 0 }}>
          Saved.
        </p>
      )}
      <button className="btn btn-primary" disabled={!changed || busy || (adult && picked.length === 0)}>
        {busy ? 'Saving…' : 'Save changes'}
      </button>
    </form>
  );
}

function DeleteAccount({ u }: { u: AdminUser }) {
  const [dialog, confirm] = useConfirm();
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    const ok = await confirm({
      title: `Delete ${u.name}’s account?`,
      body: 'This removes the account and everything in it: tests, answers, projects, settings and sign-ins. It can’t be undone.',
      confirmLabel: 'Delete account',
      danger: true,
      typeToConfirm: u.name,
    });
    if (!ok) return;
    try {
      await api.adminDeleteUser(u.id);
      navigate('/admin/users');
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <>
      <button type="button" className="btn btn-danger" onClick={remove}>
        Delete account
      </button>
      {error && (
        <p className="small error" role="alert">
          {error}
        </p>
      )}
      {dialog}
    </>
  );
}

/** Someone's finished tests, newest first; each opens with its answers. */
function UserTests({ tests }: { tests: AdminTestRow[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? tests : tests.slice(0, 10);
  return (
    <section aria-label="Tests" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2 className="label">Tests ({tests.length})</h2>
      {tests.length === 0 && <p className="small muted">No finished tests yet.</p>}
      {shown.map((t) => (
        <TestRow key={t.id} t={t} withName={false} />
      ))}
      {!all && tests.length > shown.length && (
        <button type="button" className="btn btn-outline" onClick={() => setAll(true)}>
          Show all {tests.length}
        </button>
      )}
    </section>
  );
}

/** Everyone's finished tests, the last 7 days or all time, newest first. */
export function AdminTestsScreen({ range }: { range: 'week' | 'all' }) {
  const data = useLoad(() => api.adminTests(range), [range]);
  const [query, setQuery] = useState('');
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const { tests, total, average } = data.data;
  const q = query.trim().toLowerCase();
  const shown = tests.filter((t) => !q || t.name.toLowerCase().includes(q));
  return (
    <div className="screen">
      <div className="body">
        <Header back="/admin" label="Admin" title={range === 'week' ? 'Tests, last 7 days' : 'Tests, all time'} />
        <div className="chips" role="group" aria-label="When">
          <Link to="/admin/tests/week" className="chip" aria-pressed={range === 'week'}>
            Last 7 days
          </Link>
          <Link to="/admin/tests/all" className="chip" aria-pressed={range === 'all'}>
            All time
          </Link>
        </div>
        {range === 'week' && average !== null && <p className="small">Average score: {average}%</p>}
        <div className="field">
          <label htmlFor="test-search">Search by name</label>
          <input id="test-search" className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
        </div>
        <p className="small muted" role="status">
          {q ? `${shown.length} of ` : ''}
          {tests.length < total ? `the newest ${tests.length} of ${total} tests` : `${tests.length} ${tests.length === 1 ? 'test' : 'tests'}`}
        </p>
        {shown.map((t) => (
          <TestRow key={t.id} t={t} withName />
        ))}
      </div>
      <TabBar current="/admin" tutor />
    </div>
  );
}

/** One finished test: every question, the answer given and the right one. Only reads. */
export function AdminTestScreen({ id }: { id: string }) {
  const data = useLoad(() => api.adminTest(id), [id]);
  const [onlyMissed, setOnlyMissed] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const t = data.data;
  const shown = onlyMissed ? t.review.filter((x) => !x.correct) : t.review;
  return (
    <div className="screen">
      <div className="body">
        <Header back={`/admin/users/${t.userId}`} label={t.name} title={`${KIND_LABEL[t.kind]} test, ${calendarDay(t.forDate)}`} />
        <div className="stats three">
          <Stat value={`${t.percent}%`} label={`${t.correct} of ${t.total} right`} />
          <Stat value={`${t.minutes} min`} label="Time taken" />
          <Stat value={t.subjects.length} label={t.subjects.join(', ') || 'Subjects'} />
        </div>
        <div className="chips" role="group" aria-label="Show">
          <button type="button" className="chip" aria-pressed={!onlyMissed} onClick={() => setOnlyMissed(false)}>
            All {t.total}
          </button>
          <button type="button" className="chip" aria-pressed={onlyMissed} onClick={() => setOnlyMissed(true)}>
            Missed {t.total - t.correct}
          </button>
        </div>
        {shown.length === 0 && <p className="muted">Every answer right.</p>}
        {shown.map((m) => (
          <article key={m.position} className="card" style={{ borderRadius: 16, padding: '14px 16px', gap: 8 }}>
            <div className="row small muted" style={{ gap: 8, fontWeight: 700, flexWrap: 'wrap' }}>
              <span className={`pill${m.correct ? '' : ' warn'}`}>{m.correct ? 'Right' : m.chosenKey ? 'Missed' : 'Not answered'}</span>
              Question {m.position}, {m.shortName}
              {m.topicName ? `: ${m.topicName}` : ''}
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.4, whiteSpace: 'pre-line' }}>{m.prompt}</div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--text-2)' }}>
              {!m.correct && (
                <>
                  <b>Their answer:</b> {m.chosenText ?? 'Not answered'}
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
      <TabBar current="/admin" tutor />
    </div>
  );
}

/** Who one kind of scheduled email went for in the last 7 days, newest first. */
export function AdminEmailsScreen({ kind }: { kind: AdminEmailKind }) {
  const data = useLoad(() => api.adminEmails(kind), [kind]);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const { sends } = data.data;
  return (
    <div className="screen">
      <div className="body">
        <Header back="/admin" label="Admin" title={`${EMAIL_LABEL[kind]}, last 7 days`} />
        <p className="small muted" role="status">
          {sends.length} sent{kind === 'report' ? ', each to the student’s parent' : ''}
        </p>
        {sends.length === 0 && <p className="muted">None in the last 7 days.</p>}
        {sends.map((r) => (
          <Link key={`${r.userId}-${r.forDate}`} to={`/admin/users/${r.userId}`} className="card admin-user">
            <b>{r.name}</b>
            <span className="small muted">Sent {when(r.at)}</span>
          </Link>
        ))}
      </div>
      <TabBar current="/admin" tutor />
    </div>
  );
}
