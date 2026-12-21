import {
  checkStudentChoice,
  COUNTRIES,
  countrySubjects,
  describeSplit,
  examShortName,
  examsRequiring,
  MAX_STUDENT_SUBJECTS,
  requiredSubjects,
  STUDENT_QUESTIONS_PER_DAY,
} from '@linkedit/core';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, localTimeZone, type ConsentRequest, type Me, type ParentDetails, type StudentSignup } from '../api';
import { Link, navigate } from '../router';
import { currentAppearance } from '../theme';
import { Brand, Failed, Icon, Loading, StepHeader, TabBar } from '../ui';
import { useLoad } from '../useLoad';

// Student sign-up, S2 to S5, and the parent's approval page (P1).

interface Draft {
  country: string;
  examIds: string[];
  subjectIds: string[];
  firstName: string;
  parent: { name: string; email: string; phone: string };
}

const DRAFT_KEY = 'linkedit-student-draft';
const NEW_DRAFT: Draft = {
  country: 'Nigeria',
  examIds: ['waec', 'jamb'],
  subjectIds: ['english-language', 'mathematics', 'physics', 'chemistry', 'biology'],
  firstName: '',
  parent: { name: '', email: '', phone: '' },
};

/** The answers so far, kept in this tab so Back and a reload don't lose them. */
function readDraft(): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function saveDraft(d: Draft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
  } catch {
    // Not kept: the screens still work, Back just starts from the defaults.
  }
}

/** The draft, or what the server already has for this student, or the design's defaults. */
function useDraft(): [Draft, (d: Draft) => void] {
  const [draft, setDraft] = useState<Draft>(() => readDraft() ?? NEW_DRAFT);
  useEffect(() => {
    if (readDraft()) return;
    let live = true;
    api
      .student()
      .then(({ student: s }) => {
        if (!live || !s) return;
        setDraft({
          country: s.country,
          examIds: s.examIds,
          subjectIds: s.subjectIds,
          firstName: s.firstName,
          parent: {
            name: s.parent?.name ?? '',
            email: s.parent?.email ?? '',
            phone: s.parent?.phone ?? '',
          },
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const update = (d: Draft) => {
    setDraft(d);
    saveDraft(d);
  };
  return [draft, update];
}

/**
 * The step to go back to if the server would refuse this choice, or null. It catches, for example,
 * a country changed on S2 followed by the browser's Forward button, which skips S2's Continue.
 */
function stepToFix(d: Draft): '/onboarding/exams' | '/onboarding/subjects' | null {
  const err = checkStudentChoice(d.country, d.examIds, d.subjectIds);
  if (!err) return null;
  return err === 'no_subjects' || err === 'unknown_subject' || err === 'too_many_subjects' ? '/onboarding/subjects' : '/onboarding/exams';
}

/** S2: country and exams. */
export function StudentExams() {
  const [draft, setDraft] = useDraft();
  const [error, setError] = useState<string | null>(null);
  const country = COUNTRIES.find((c) => c.name === draft.country) ?? COUNTRIES[0]!;

  function pickCountry(name: string) {
    const next = COUNTRIES.find((c) => c.name === name)!;
    setDraft({
      ...draft,
      country: name,
      examIds: draft.examIds.filter((e) => next.exams.some((x) => x.id === e)),
      // Subjects differ by country: keep only those offered in the new one.
      subjectIds: draft.subjectIds.filter((s) => next.subjects.includes(s)),
    });
  }

  function toggleExam(id: string) {
    setError(null);
    setDraft({
      ...draft,
      examIds: draft.examIds.includes(id) ? draft.examIds.filter((e) => e !== id) : [...draft.examIds, id],
    });
  }

  function next() {
    if (draft.examIds.length === 0) return setError('Choose at least one exam.');
    // Subjects an exam needs are added for the student.
    setDraft({
      ...draft,
      subjectIds: [...new Set([...requiredSubjects(draft.examIds), ...draft.subjectIds])],
    });
    navigate('/onboarding/subjects');
  }

  return (
    <div className="screen">
      <div className="body roomy">
        <StepHeader step={1} of={3} back="/onboarding/student" />
        <h1 className="h1" style={{ marginTop: 10 }}>
          Where are you, and what exams are you preparing for?
        </h1>
        <div className="label" id="country-label">
          Country
        </div>
        <div role="radiogroup" aria-labelledby="country-label" className="chips">
          {COUNTRIES.map((c) => (
            <button key={c.name} type="button" role="radio" aria-checked={c.name === country.name} className="chip" onClick={() => pickCountry(c.name)}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="label" id="exams-label">
          Exams{' '}
          <span className="muted" style={{ fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>
            (choose all that apply)
          </span>
        </div>
        <div className="stack" role="group" aria-labelledby="exams-label" style={{ gap: 8 }}>
          {country.exams.map((e) => (
            <button key={e.id} type="button" className="choice" aria-pressed={draft.examIds.includes(e.id)} onClick={() => toggleExam(e.id)}>
              <span style={{ flex: 1 }}>
                <b style={{ fontSize: 15 }}>{e.name}</b>
                <br />
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {e.desc}
                </span>
              </span>
              <span className="tick" aria-hidden="true" />
            </button>
          ))}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn btn-primary push" onClick={next}>
          Continue
        </button>
      </div>
    </div>
  );
}

/** S3: subjects, up to 9; English Language and Mathematics are fixed for the exams that need them. */
export function StudentSubjects() {
  const [draft, setDraft] = useDraft();
  const [note, setNote] = useState<string | null>(null);
  const required = requiredSubjects(draft.examIds);
  const count = draft.subjectIds.length;
  const subjects = countrySubjects(draft.country);
  // "English Language and Mathematics are required for WAEC and SAT."
  const requiredNote = required.length
    ? `English Language and Mathematics are required for ${examsRequiring(draft.examIds).map(examShortName).join(' and ')}.`
    : '';

  function toggle(id: string) {
    setNote(null);
    if (required.includes(id)) return setNote(requiredNote);
    if (draft.subjectIds.includes(id))
      return setDraft({
        ...draft,
        subjectIds: draft.subjectIds.filter((s) => s !== id),
      });
    if (count >= MAX_STUDENT_SUBJECTS) return setNote(`Pick up to ${MAX_STUDENT_SUBJECTS}. Remove one to add another.`);
    setDraft({ ...draft, subjectIds: [...draft.subjectIds, id] });
  }

  function next() {
    if (count === 0) return setNote('Choose at least one subject.');
    if (stepToFix(draft) === '/onboarding/exams') return navigate('/onboarding/exams');
    navigate('/onboarding/parent');
  }

  return (
    <div className="screen">
      <div className="body roomy">
        <StepHeader step={2} of={3} back="/onboarding/exams" />
        <h1 className="h1" style={{ marginTop: 10 }}>
          Which subjects do you want to practise?
        </h1>
        <p className="muted" style={{ margin: 0, fontSize: 14.5 }}>
          Your daily test is shared evenly across them. Pick up to {MAX_STUDENT_SUBJECTS}.
        </p>
        <div className="chips" role="group" aria-label="Subjects">
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              className="chip"
              aria-pressed={draft.subjectIds.includes(s.id)}
              aria-disabled={required.includes(s.id) || undefined}
              onClick={() => toggle(s.id)}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="card row" style={{ gap: 14 }}>
          <span className="daily-count" aria-hidden="true">
            {STUDENT_QUESTIONS_PER_DAY}
          </span>
          <div>
            <div style={{ fontWeight: 800, fontSize: 14.5 }}>Your daily test: {STUDENT_QUESTIONS_PER_DAY} questions in 1 hour</div>
            <div className="small muted">{count ? describeSplit(count) : 'No subjects chosen yet'}</div>
          </div>
        </div>
        <p className="small muted" role="status" aria-live="polite" style={{ margin: 0, lineHeight: 1.5 }}>
          {note ??
            `${requiredNote ? `${requiredNote} ` : ''}Want a different number or mix? Your tutor can change it later.`}
        </p>
        <button className="btn btn-primary push" onClick={next}>
          Continue
        </button>
      </div>
    </div>
  );
}

const ERRORS: Record<string, string> = {
  parent_required: 'Add your parent or guardian’s name and email.',
  parent_email_is_yours: 'Use your parent’s email, not your own.',
  email_unavailable: 'We saved your details, but we can’t send emails just yet. Please try again later.',
  email_failed: 'We saved your details, but the email to your parent didn’t send. Please try again.',
  too_many_emails: 'We’ve sent a few emails already. Please wait a minute and try again.',
  awaiting_approval: 'Your parent has already been asked.',
  parent_declined: 'That email’s owner said this request wasn’t for them, so we can’t email them again. Use another parent or guardian.',
  letters: 'Use letters only in names (spaces, apostrophes and hyphens are fine).',
  no_exams: 'Go back and choose your exams.',
  unknown_exam: 'Go back and choose your exams again.',
  missing_required: 'Go back and check your subjects: some are required for your exams.',
  unknown_subject: 'Go back and choose your subjects again.',
};
const errorText = (err: unknown) => (err instanceof ApiError && ERRORS[err.code]) || 'We couldn’t save that. Check the details and try again.';

/** Names go into emails, so the server takes letters, spaces, apostrophes and hyphens only. */
const NAME = /^[\p{L}\p{M}][\p{L}\p{M} '’-]*$/u;

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** S4: you and your parent. Under 18s need their parent's approval; 18 to 20s may add a parent for the Saturday report. */
export function StudentParent({ me, onDone }: { me: Me; onDone: () => Promise<void> }) {
  const [draft, setDraft] = useDraft();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsParent = me.age === null || me.age < 18;
  const firstName = draft.firstName || me.name.split(' ')[0] || '';
  const setParent = (k: keyof Draft['parent'], v: string) => setDraft({ ...draft, firstName, parent: { ...draft.parent, [k]: v } });
  const hasParent = draft.parent.name.trim() !== '' || draft.parent.email.trim() !== '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const fix = stepToFix(draft);
    if (fix) return navigate(fix);
    if (!firstName.trim()) return setError('Add your first name.');
    if (!NAME.test(firstName.trim()) || (draft.parent.name.trim() && !NAME.test(draft.parent.name.trim()))) return setError(ERRORS.letters!);
    if ((needsParent || hasParent) && (!draft.parent.name.trim() || !draft.parent.email.trim())) return setError(ERRORS.parent_required!);
    if (draft.parent.email.trim().toLowerCase() === me.email.toLowerCase()) return setError(ERRORS.parent_email_is_yours!);
    setBusy(true);
    try {
      const parent: ParentDetails | null =
        needsParent || hasParent
          ? {
              name: draft.parent.name.trim(),
              email: draft.parent.email.trim(),
              phone: draft.parent.phone.trim() || undefined,
            }
          : null;
      const res = await api.studentDetails({
        country: draft.country,
        examIds: draft.examIds,
        subjectIds: draft.subjectIds,
        firstName: firstName.trim(),
        parent,
        timeZone: localTimeZone(),
        ...currentAppearance(),
      });
      sessionStorage.removeItem(DRAFT_KEY);
      await onDone();
      navigate(res.status === 'open' ? '/today' : '/onboarding/waiting', {
        replace: true,
      });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="screen" onSubmit={submit} noValidate>
      <div className="body" style={{ gap: 12 }}>
        <StepHeader step={3} of={3} back="/onboarding/subjects" />
        <h1 className="h1" style={{ marginTop: 10 }}>
          You and your parent
        </h1>
        <h2 className="label muted">About you</h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 10,
          }}
        >
          <div className="field">
            <label htmlFor="first">First name</label>
            <input
              id="first"
              className="input"
              autoComplete="given-name"
              value={firstName}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="dob">Date of birth</label>
            <input id="dob" className="input" readOnly value={me.dateOfBirth ? longDate(me.dateOfBirth) : ''} aria-describedby="dob-change" />
            <Link id="dob-change" to="/onboarding/about" className="small">
              Change
            </Link>
          </div>
        </div>
        <div className="field">
          <label htmlFor="mine">Your email</label>
          <input id="mine" className="input" readOnly value={me.email} />
        </div>
        <h2 className="label muted" style={{ marginTop: 6 }}>
          Parent or guardian{needsParent ? '' : ' (optional)'}
        </h2>
        <div className="field">
          <label htmlFor="pname">Full name</label>
          <input id="pname" className="input" autoComplete="off" value={draft.parent.name} maxLength={80} onChange={(e) => setParent('name', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pemail">Email</label>
          <input
            id="pemail"
            className="input"
            type="email"
            autoComplete="off"
            value={draft.parent.email}
            maxLength={254}
            onChange={(e) => setParent('email', e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="pphone">Phone (WhatsApp if possible)</label>
          <input
            id="pphone"
            className="input"
            type="tel"
            autoComplete="off"
            value={draft.parent.phone}
            maxLength={20}
            onChange={(e) => setParent('phone', e.target.value)}
          />
        </div>
        <div className="callout">
          <Icon.lock />
          <span>
            {needsParent
              ? 'We’ll email them to approve your account, then send a progress report every Saturday. WhatsApp updates are coming later.'
              : 'You’re 18 or over, so your account opens straight away. Add a parent if you’d like them to get a progress report every Saturday.'}
          </span>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="footer">
        <button className="btn btn-accent" type="submit" disabled={busy}>
          {busy ? 'Sending…' : needsParent ? 'Send for approval' : 'Start practising'}
        </button>
      </div>
    </form>
  );
}

/** S5: waiting for the parent's approval. */
export function StudentWaiting({ me, onApproved, onSignedOut }: { me: Me; onApproved: () => Promise<void>; onSignedOut: () => void }) {
  const data = useLoad(() => api.student());
  const [student, setStudent] = useState<StudentSignup | null>(null);
  const [showEmail, setShowEmail] = useState(false);
  const [changing, setChanging] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [parent, setParent] = useState({ name: '', email: '', phone: '' });

  useEffect(() => {
    if (data.status !== 'ready') return;
    setStudent(data.data.student);
    // Nothing sent yet (or no parent): back to the details.
    if (!data.data.student?.parent) navigate('/onboarding/exams', { replace: true });
  }, [data]);

  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  if (!student?.parent) return null;

  const expired = student.expiresAt !== null && new Date(student.expiresAt).getTime() < Date.now();
  const parentFirst = student.parent.name.split(' ')[0];

  async function check() {
    setStatus(null);
    await onApproved();
    // Still here means still waiting: App moves an approved student on to Today.
    setStatus(`Not approved yet. Ask ${parentFirst} to open the email from linkedIt.`);
  }

  async function resend(details?: ParentDetails) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await api.resendConsent(details);
      setStudent(res.student);
      setChanging(false);
      setStatus(`Sent to ${res.student.parent?.email}.`);
    } catch (err) {
      setStatus(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function submitChange(e: FormEvent) {
    e.preventDefault();
    if (!parent.name.trim() || !parent.email.trim()) return setStatus(ERRORS.parent_required!);
    if (!NAME.test(parent.name.trim())) return setStatus(ERRORS.letters!);
    if (parent.email.trim().toLowerCase() === me.email.toLowerCase()) return setStatus(ERRORS.parent_email_is_yours!);
    void resend({
      name: parent.name.trim(),
      email: parent.email.trim(),
      phone: parent.phone.trim() || undefined,
    });
  }

  /** Withdraws the request (the parent's link stops working) and goes back to the age check. */
  async function restart() {
    setBusy(true);
    try {
      await api.restartStudent();
      await onApproved();
      navigate('/onboarding/about', { replace: true });
    } catch {
      setStatus('That didn’t work. Please try again.');
      setBusy(false);
    }
  }

  async function signOut() {
    await api.logout();
    onSignedOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="screen">
      <div className="body roomy">
        <span className="label muted">Waiting for approval</span>
        <span className="wait-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 7l9 6 9-6" />
          </svg>
        </span>
        <h1 className="h1">Almost there, {student.firstName}</h1>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          We’ve emailed <b style={{ color: 'var(--text)' }}>{student.parent.email}</b>. Your account opens as soon as they approve it.
        </p>
        <ol className="wait-steps">
          <li className="done">
            <b>Account created</b>
            <span>Exams and subjects saved</span>
          </li>
          <li className="now">
            <b>Parent approves by email</b>
            <span>Waiting for {student.parent.name}</span>
          </li>
          <li>
            <b>Your daily {STUDENT_QUESTIONS_PER_DAY}-question test</b>
            <span>Exam practice tests open soon</span>
          </li>
        </ol>
        <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
          {expired
            ? 'The approval link has expired. Send your parent a new one.'
            : 'The approval link lasts 7 days. Ask your parent to check their spam folder if it hasn’t arrived.'}
        </p>
        {showEmail && student.emailPreview && (
          <div className="card email-preview">
            <div className="small muted">To {student.emailPreview.to}</div>
            <div style={{ fontWeight: 800, margin: '4px 0 8px' }}>{student.emailPreview.subject}</div>
            <div
              style={{
                whiteSpace: 'pre-wrap',
                fontSize: 13.5,
                lineHeight: 1.5,
              }}
            >
              {student.emailPreview.text}
            </div>
          </div>
        )}
        {changing && (
          <form className="card stack" style={{ gap: 10 }} onSubmit={submitChange} noValidate>
            <div className="field">
              <label htmlFor="cname">Parent’s full name</label>
              <input id="cname" className="input" value={parent.name} maxLength={80} onChange={(e) => setParent({ ...parent, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="cemail">Parent’s email</label>
              <input
                id="cemail"
                className="input"
                type="email"
                value={parent.email}
                maxLength={254}
                onChange={(e) => setParent({ ...parent, email: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="cphone">Phone (optional)</label>
              <input
                id="cphone"
                className="input"
                type="tel"
                value={parent.phone}
                maxLength={20}
                onChange={(e) => setParent({ ...parent, phone: e.target.value })}
              />
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send to this email'}
            </button>
          </form>
        )}
        <p className="small" role="status" aria-live="polite" style={{ minHeight: 18, margin: 0 }}>
          {status}
        </p>
        <div className="stack push" style={{ gap: 8 }}>
          <button className="btn btn-primary" onClick={() => setShowEmail((v) => !v)} aria-expanded={showEmail}>
            {showEmail ? 'Hide the parent’s email' : 'See the parent’s email'}
          </button>
          <button className="btn btn-accent" onClick={() => void check()}>
            Continue once approved
          </button>
          <button className="link-btn" onClick={() => void resend()} disabled={busy}>
            Send the email again
          </button>
          <button
            className="link-btn"
            onClick={() => {
              setParent({
                name: student.parent!.name,
                email: '',
                phone: student.parent!.phone ?? '',
              });
              setChanging((v) => !v);
            }}
            aria-expanded={changing}
          >
            Change the parent’s email
          </button>
          <button className="link-btn" onClick={() => void restart()} disabled={busy}>
            I entered the wrong date of birth
          </button>
          <button className="link-btn" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Today for students until their daily test arrives (phase 4). */
export function StudentToday({ me }: { me: Me }) {
  const data = useLoad(() => api.settings());
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const subjects = data.data.subjects;
  return (
    <div className="screen">
      <div className="body">
        <h1 className="h1" style={{ fontSize: 26 }}>
          Hello, {me.name.split(' ')[0]}
        </h1>
        <div className="card dark stack" style={{ gap: 10 }}>
          <div className="label" style={{ color: 'var(--on-hero-muted)' }}>
            Your daily test
          </div>
          <div style={{ fontSize: 23, fontWeight: 800, letterSpacing: '-0.02em' }}>{STUDENT_QUESTIONS_PER_DAY} questions in 1 hour</div>
          <div className="small" style={{ color: 'var(--on-hero-muted)' }}>
            {describeSplit(subjects.length)}
          </div>
        </div>
        <div className="card">
          <h2 className="h2">Opening soon</h2>
          <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
            We’re getting the exam practice questions ready. We’ll email you when your first test is waiting.
          </p>
        </div>
        <h2 className="label muted">Your subjects</h2>
        <div className="chips">
          {subjects.map((s) => (
            <span key={s.id} className="chip" aria-pressed="true">
              {s.name}
            </span>
          ))}
        </div>
      </div>
      <TabBar current="/today" student />
    </div>
  );
}

/** P1: the parent's approval page, opened from the email. No sign-in: the link is the permission. */
export function Consent({ token }: { token: string }) {
  const data = useLoad(() => api.consent(token));
  const [confirmReject, setConfirmReject] = useState(() => new URLSearchParams(window.location.search).get('choice') === 'reject');
  const [result, setResult] = useState<'approved' | 'rejected' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') {
    const expired = data.error instanceof ApiError && data.error.status === 410;
    const gone = data.error instanceof ApiError && data.error.status === 404;
    if (!expired && !gone) return <Failed onRetry={data.reload} />;
    return (
      <ConsentFrame title={expired ? 'This link has expired' : 'This link no longer works'}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          {expired
            ? 'Approval links last 7 days. Ask your child to send a new one from the linkedIt app.'
            : 'A newer email may have replaced it, or the request was closed. If you’re expecting one, ask your child to send it again from the app.'}
        </p>
      </ConsentFrame>
    );
  }

  const r: ConsentRequest = data.data;
  const status = result ?? r.status;

  async function decide(decision: 'approve' | 'reject') {
    setBusy(true);
    setError(false);
    try {
      setResult((await api.decide(token, decision)).status);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  if (status === 'approved') {
    return (
      <ConsentFrame title={`${r.firstName}’s account is open`}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          Thank you. We’ve told {r.firstName}, and you’ll get a progress email every Saturday.
        </p>
      </ConsentFrame>
    );
  }
  if (status === 'rejected') {
    return (
      <ConsentFrame title="Request deleted">
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          We’ve deleted the request and everything entered with it. We won’t email you about it again.
        </p>
      </ConsentFrame>
    );
  }

  if (confirmReject) {
    return (
      <ConsentFrame title={`Not your child?`}>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          We’ll delete this request and everything entered with it. This can’t be undone.
        </p>
        {error && (
          <p className="error" role="alert">
            That didn’t work. Please try again.
          </p>
        )}
        <div className="stack push" style={{ gap: 8 }}>
          <button className="btn btn-primary" onClick={() => void decide('reject')} disabled={busy}>
            Yes, delete it
          </button>
          <button className="btn btn-secondary" onClick={() => setConfirmReject(false)}>
            Go back
          </button>
        </div>
      </ConsentFrame>
    );
  }

  return (
    <ConsentFrame title={`${r.firstName} wants to practise for ${r.exams.map((e) => e.replace(/\s*\(.*\)$/, '')).join(' and ')}`}>
      <p style={{ margin: 0, lineHeight: 1.55 }}>
        {r.firstName}
        {r.dateOfBirth ? ` (born ${longDate(r.dateOfBirth)})` : ''} has asked to join linkedIt and named you{r.parentName ? `, ${r.parentName},` : ''} as parent
        or guardian. Because {r.firstName} is under 18, we need your approval first.
      </p>
      <div className="card">
        <div style={{ fontWeight: 800, marginBottom: 6 }}>If you approve, {r.firstName} gets</div>
        <ul
          style={{
            margin: 0,
            paddingLeft: 20,
            lineHeight: 1.6,
            fontSize: 14.5,
          }}
        >
          <li>A daily practice test: {r.questionsPerDay} questions in 1 hour</li>
          <li>Subjects: {r.subjects.join(', ')}</li>
          <li>A progress email to you every Saturday</li>
        </ul>
      </div>
      <p className="small muted" style={{ margin: 0, lineHeight: 1.5 }}>
        We keep {r.firstName}’s name, email, date of birth, exams, subjects and test answers, and your name, email and phone for the Saturday report. No
        adverts, no public profile, no posting to social media. To close {r.firstName}’s account at any time, reply to the email we sent you.
      </p>
      {error && (
        <p className="error" role="alert">
          That didn’t work. Please try again.
        </p>
      )}
      <div className="stack push" style={{ gap: 8 }}>
        <button className="btn btn-primary" onClick={() => void decide('approve')} disabled={busy}>
          Approve {r.firstName}’s account
        </button>
        <button className="btn btn-secondary" onClick={() => setConfirmReject(true)}>
          This isn’t my child
        </button>
      </div>
    </ConsentFrame>
  );
}

function ConsentFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="screen">
      <div className="body roomy">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Brand />
          <span className="small muted">No sign-in needed</span>
        </div>
        <h1 className="h1" style={{ marginTop: 12 }}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
