import { checkProfile, describeTestDays } from '@linkedit/core';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type Me, type Settings as SettingsData, type StudentProfile, type Subject } from '../api';
import { fitProfile, ProfilePicker, staleExams, type ProfileValue } from '../ProfilePicker';
import { missingText, promptText } from '../profile-text';
import { InstallButton } from '../InstallButton';
import { Link, navigate } from '../router';
import { appearanceSummary } from './Appearance';
import { Avatar, Failed, Icon, Loading, Stepper, Switch, TabBar, useConfirm } from '../ui';
import { EmailTimesEditor, EmailTimesSummary, TestDaysPicker } from '../Schedule';
import { countTestDays, daysText, hourLabel } from '../schedule-text';
import { useLoad } from '../useLoad';

// Shown when no date of birth was saved (accounts made before it was kept).
const AGE_LABELS: Record<NonNullable<Me['ageBand']>, string> = {
  under13: 'Under 13',
  student: '13 to 20',
  adult: '21 and over',
};

/** A student's daily test, set with their tutor and parent rather than here. */
function StudentTest({ subjects, questionsPerDay, testDays }: { subjects: SettingsData['subjects']; questionsPerDay: number; testDays: string }) {
  return (
    <>
      <h2 className="label muted">Your daily test</h2>
      <div className="list">
        <div className="list-row">
          <div style={{ flex: 1 }}>
            <div className="title">
              {questionsPerDay} questions in {questionsPerDay} minutes
            </div>
            <div className="small muted">{subjects.map((x) => x.name).join(', ')}</div>
          </div>
        </div>
        <div className="list-row">
          <span className="title" style={{ flex: 1 }}>
            Test days
          </span>
          <span className="small muted">{describeTestDays(testDays).replace(/^./, (c) => c.toUpperCase())}</span>
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Want a different number or mix? <Link to="/my-tutor">Ask your tutor</Link>; your parent can change it too.
      </p>
    </>
  );
}

/** 13 Settings */
export function Settings({ me, onSignedOut }: { me: Me; onSignedOut: () => void }) {
  // A student's profile; if it can't load, Settings shows without it.
  const data = useLoad(() =>
    Promise.all([api.settings(), api.subjects(), me.student?.stage === 'open' ? api.studentProfile().catch(() => null) : Promise.resolve(null)]),
  );
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  return <SettingsForm me={me} initial={data.data[0]} allSubjects={data.data[1]} profile={data.data[2]} onSignedOut={onSignedOut} />;
}

function SettingsForm({
  me,
  initial,
  allSubjects,
  profile,
  onSignedOut,
}: {
  me: Me;
  initial: SettingsData;
  allSubjects: Subject[];
  /** A student's country, region, class and exams; null for everyone else. */
  profile: StudentProfile | null;
  onSignedOut: () => void;
}) {
  const [s, setS] = useState(initial);
  const [dialog, confirm] = useConfirm();
  const [subjectIds, setSubjectIds] = useState(initial.subjects.map((x) => x.id));
  const [testDays, setTestDays] = useState(initial.testDays);
  const [status, setStatus] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  /** Saves changes one at a time, in order. If one fails, shows what the server actually has. */
  function save(patch: Parameters<typeof api.updateSettings>[0]) {
    setStatus(null);
    queue.current = queue.current.then(async () => {
      try {
        await api.updateSettings(patch);
        setStatus('Saved. Changes apply from your next quiz.');
      } catch {
        setStatus('Couldn’t save that change. Please try again.');
        const fresh = await api.settings().catch(() => null);
        if (fresh) {
          setS(fresh);
          setSubjectIds(fresh.subjects.map((x) => x.id));
          setTestDays(fresh.testDays);
        }
      }
    });
  }

  function toggleSubject(id: string) {
    const next = subjectIds.includes(id) ? subjectIds.filter((x) => x !== id) : [...subjectIds, id];
    if (next.length === 0) return setStatus('Keep at least one subject.');
    setSubjectIds(next);
    save({ subjectIds: next });
  }

  function set<K extends 'questionsPerDay' | 'morningReminder' | 'eveningNudge'>(key: K, value: SettingsData[K]) {
    setS((x) => ({ ...x, [key]: value }));
    save({ [key]: value });
  }

  async function signOut() {
    await api.logout();
    onSignedOut();
    navigate('/', { replace: true });
  }

  async function deleteAccount() {
    const sure = await confirm({
      title: 'Delete your account?',
      body: 'Your account and all your quiz history will be deleted. This can’t be undone.',
      confirmLabel: 'Delete my account',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!sure) return;
    try {
      await api.deleteAccount();
      onSignedOut();
      navigate('/', { replace: true });
    } catch {
      setStatus('Couldn’t delete your account. Please try again.');
    }
  }

  return (
    <div className="screen">
      {dialog}
      <div className="body">
        <h1 className="h1" style={{ fontSize: 26 }}>
          Settings
        </h1>
        <div className="card">
          <div className="row" style={{ gap: 14 }}>
            <Avatar name={me.name} src={me.pictureUrl} size={52} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{me.name}</div>
              <div className="muted" style={{ fontSize: 13.5, overflowWrap: 'anywhere' }}>
                {me.email}
              </div>
            </div>
          </div>
          <dl className="account-facts">
            <div>
              <dt>Age</dt>
              <dd>{me.age ?? AGE_LABELS[me.ageBand ?? 'adult']}</dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>{me.role === 'admin' ? 'Admin' : me.role === 'tutor' ? 'Tutor' : me.ageBand === 'adult' ? 'Skills and projects' : 'Exam practice'}</dd>
            </div>
            <div>
              <dt>Joined</dt>
              <dd>
                {new Date(me.joinedAt).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </dd>
            </div>
          </dl>
        </div>

        {profile && <ProfileSection initial={profile} />}

        {(me.role === 'tutor' || me.role === 'admin') && (
          <>
            <h2 className="label muted">Tutoring</h2>
            <div className="list">
              <Link to="/students" className="list-row plain-link">
                <span style={{ flex: 1 }}>
                  <span className="title" style={{ display: 'block' }}>
                    Your students
                  </span>
                  <span className="small muted">{me.role === 'admin' ? 'As the default tutor: students without their own' : 'Their tests, requests and your tutor code'}</span>
                </span>
              </Link>
            </div>
          </>
        )}

        {me.role === 'tutor' ? null : me.student ? (
          <StudentTest subjects={s.subjects} questionsPerDay={s.questionsPerDay} testDays={s.testDays} />
        ) : (
          <>
            <h2 className="label muted">Quiz</h2>
            <div className="list">
              <div className="list-row">
                <div style={{ flex: 1 }}>
                  <div className="title">Questions per day</div>
                  <div className="small muted">One minute per question</div>
                </div>
                <Stepper label="Questions per day" value={s.questionsPerDay} min={3} max={30} onChange={(n) => set('questionsPerDay', n)} />
              </div>
              <div
                className="list-row"
                style={{
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 8,
                }}
              >
                <div className="title">Subjects</div>
                <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  {allSubjects.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      className="choice"
                      aria-pressed={subjectIds.includes(sub.id)}
                      style={{
                        width: 'auto',
                        minHeight: 44,
                        padding: '8px 12px',
                        gap: 8,
                      }}
                      onClick={() => toggleSubject(sub.id)}
                    >
                      <span
                        className="tick"
                        aria-hidden="true"
                        style={{
                          width: 18,
                          height: 18,
                          backgroundSize: '18px',
                        }}
                      />
                      {sub.shortName}
                    </button>
                  ))}
                </div>
              </div>
              <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
                <div className="title" id="test-days-label">
                  Test days
                </div>
                <TestDaysPicker
                  value={testDays}
                  min={s.minTestDays}
                  onChange={(v) => {
                    setTestDays(v);
                    if (countTestDays(v) >= s.minTestDays) save({ testDays: v });
                  }}
                />
              </div>
              <div className="list-row">
                <div style={{ flex: 1 }}>
                  <div className="title">Morning reminder</div>
                  <div className="small muted">
                    {hourLabel(s.emails.morning.hour)}, {daysText(s.emails.morning.days)}, by email
                  </div>
                </div>
                <Switch label="Morning reminder" checked={s.morningReminder} onChange={(v) => set('morningReminder', v)} />
              </div>
              <div className="list-row">
                <div style={{ flex: 1 }}>
                  <div className="title">Evening nudge</div>
                  <div className="small muted">
                    {hourLabel(s.emails.evening.hour)}, {daysText(s.emails.evening.days)}, only if you haven’t done the quiz
                  </div>
                </div>
                <Switch label="Evening nudge" checked={s.eveningNudge} onChange={(v) => set('eveningNudge', v)} />
              </div>
            </div>
          </>
        )}
        {me.role !== 'tutor' && (
          <>
            <h2 className="label muted">Email times</h2>
            {s.canEditEmails ? (
              <EmailTimesEditor
                value={s.emails}
                showReport={s.parentReport}
                onChange={(emails) => {
                  setS((x) => ({ ...x, emails }));
                  save({ emails });
                }}
              />
            ) : (
              <EmailTimesSummary value={s.emails} showReport={s.parentReport} />
            )}
            <p className="small muted" style={{ margin: 0 }}>
              {s.canEditEmails
                ? 'In your time zone. The reminders only come on test days.'
                : s.emailsSetBy === 'admin'
                  ? 'Set by linkedIt. Your tutor can change them.'
                  : s.emailsSetBy === 'tutor'
                    ? 'Set by your tutor, who can change them.'
                    : 'Your tutor can change these.'}
            </p>
          </>
        )}
        <p className="small muted" role="status" aria-live="polite" style={{ minHeight: 18 }}>
          {status}
        </p>

        {!me.student && me.role !== 'tutor' && (
          <>
            <h2 className="label muted">Connections</h2>
            <div className="list">
              {[
                ['GitHub', 'Ticks milestones from your commits'],
                ['LinkedIn', 'Post finished projects'],
                ['Google Sheet sync', 'A copy of your progress in your Drive'],
              ].map(([name, desc]) => (
                <div key={name} className="list-row">
                  <div style={{ flex: 1 }}>
                    <div className="title">{name}</div>
                    <div className="small muted">{desc}</div>
                  </div>
                  <span className="pill" style={{ background: 'var(--soft)', color: 'var(--muted)' }}>
                    Coming soon
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        <h2 className="label muted">App and data</h2>
        <div className="list">
          <Link to="/settings/appearance" className="list-row look-row">
            <span className="look-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="9" cy="12" r="6" />
                <circle cx="15" cy="12" r="6" />
              </svg>
            </span>
            <span style={{ flex: 1 }}>
              <span className="title" style={{ display: 'block' }}>
                Appearance
              </span>
              <span className="small muted">{appearanceSummary()}</span>
            </span>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden="true"
              className="muted"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
          <div className="list-row">
            <div className="title" style={{ flex: 1 }}>
              Install linkedIt on this device
            </div>
            <InstallButton className="btn btn-secondary btn-inline" />
          </div>
          <div className="list-row">
            <a
              className="title row"
              href="/api/me/export"
              download
              style={{
                gap: 8,
                color: 'var(--primary)',
                textDecoration: 'none',
              }}
            >
              <Icon.download />
              Download my data
            </a>
          </div>
          <div className="list-row">
            <button className="link-btn danger" style={{ padding: 0 }} onClick={deleteAccount}>
              Delete my account
            </button>
          </div>
        </div>
        <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
          We keep the time, device and rough location (city) of each sign-in for 90 days, to keep your account safe. It’s in the data you can download.
        </p>
        <button className="btn btn-secondary" onClick={signOut}>
          Sign out
        </button>
      </div>
      <TabBar current="/settings" student={!!me.student} tutor={me.role === 'tutor'} />
    </div>
  );
}

const PROFILE_ERRORS: Record<string, string> = {
  unknown_country: 'Choose your country.',
  unknown_region: 'Choose where you live.',
  unknown_class: 'Choose your class.',
  region_needed: 'Choose where you live.',
  no_exams: 'Choose at least one exam.',
  retired_exam: 'Choose your exact exam.',
  unknown_exam: 'Choose exams offered for your class.',
};

/** A student's country, region, class and exams. Saving changes these only, never their subjects. */
function ProfileSection({ initial }: { initial: StudentProfile }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState<ProfileValue>({
    country: initial.country,
    region: initial.region,
    classId: initial.classId ?? '',
    examIds: initial.examIds,
  });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const changed =
    JSON.stringify(draft) !== JSON.stringify({ country: saved.country, region: saved.region, classId: saved.classId ?? '', examIds: saved.examIds });
  const problem = checkProfile(draft);
  // Why Save is off, once the student has changed something.
  const blocked = !changed || !problem ? null : staleExams(draft).length > 0 && draft.classId ? 'Untick the exams no longer offered for your class.' : PROFILE_ERRORS[problem];

  // Today's "Update your profile" card links here.
  useEffect(() => {
    if (window.location.hash === '#profile') document.getElementById('profile')?.scrollIntoView({ block: 'start' });
  }, []);

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const next = await api.setStudentProfile(draft);
      setSaved(next);
      setStatus('Saved.');
    } catch (err) {
      setStatus((err instanceof ApiError && PROFILE_ERRORS[err.code]) || 'Couldn’t save your profile. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="profile" aria-labelledby="profile-label" className="stack" style={{ gap: 10 }}>
      <h2 className="label muted" id="profile-label">
        Profile
      </h2>
      {saved.profileUpdate && <p className="banner static">{promptText(saved.profileUpdate)}</p>}
      <ProfilePicker
        value={draft}
        onChange={(v) => {
          setStatus(null);
          setDraft(fitProfile(v));
        }}
      />
      {saved.missingRequired.length > 0 && !changed && (
        <p className="small" style={{ margin: 0, color: 'var(--warn-ink)' }}>
          {missingText(saved.examIds, saved.missingRequired)}
        </p>
      )}
      {blocked && (
        <p className="small" style={{ margin: 0, color: 'var(--warn-ink)' }}>
          {blocked}
        </p>
      )}
      {status && (
        <p className="small muted" role="status" style={{ margin: 0 }}>
          {status}
        </p>
      )}
      <button type="button" className="btn btn-primary" disabled={busy || !changed || problem !== null} onClick={() => void save()}>
        {busy ? 'Saving…' : 'Save profile'}
      </button>
    </section>
  );
}
