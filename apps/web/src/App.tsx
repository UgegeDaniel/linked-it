import { useCallback, useEffect, useState } from 'react';
import { api, getMe, type Me } from './api';
import { artFor, Backdrop } from './art';
import { AdminEmailsScreen, AdminOverviewScreen, AdminTestScreen, AdminTestsScreen, AdminUserScreen, AdminUsersScreen } from './screens/Admin';
import { isPeopleFilter } from './admin-filters';
import { AppearanceScreen } from './screens/Appearance';
import { adoptAppearance } from './theme';
import { match, navigate, usePath } from './router';
import { Notes, ProgressScreen, Quiz, Results, Today } from './screens/Learn';
import { HandIn, ProjectScreen, Share } from './screens/Project';
import { Settings } from './screens/Settings';
import { About, Landing, Setup, StudentHandoff, TooYoung, Welcome } from './screens/SignUp';
import { Consent, StudentExams, StudentParent, StudentSubjects, StudentWaiting } from './screens/Student';
import { sendPending, setPendingUser, StudentExtra, StudentHistoryScreen, StudentResults, StudentReview, StudentTest, StudentToday } from './screens/StudentTest';
import { ReportPage, StopEmails } from './screens/Report';
import { AddTutor, MyTutor, ParentChange, TutorHome, TutorRequests, TutorReview, TutorSignup, TutorStudentScreen } from './screens/Tutor';
import { Failed, Loading, setAdminTab } from './ui';
import { atLeast } from './useLoad';

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; me: Me | null };

const SIGNED_OUT_PATHS = ['/', '/too-young'];
/** Student sign-up, S2 to S4 (S5 is /onboarding/waiting). */
const STUDENT_PATHS = ['/onboarding/student', '/onboarding/exams', '/onboarding/subjects', '/onboarding/parent'];
const ONBOARDING_PATHS = ['/welcome', '/onboarding/about', '/onboarding/setup', '/onboarding/waiting', '/onboarding/tutor', ...STUDENT_PATHS];
/** Adults' screens; students go to Today instead. */
const ADULT_ONLY = ['/project', '/progress', '/quiz'];
/** Students' test screens; adults go to Today instead. */
const STUDENT_ONLY = ['/test', '/history', '/extra', '/my-tutor'];
/** Tutors' screens, for tutors and admins (the default tutor). */
const TUTOR_ONLY = ['/students', '/requests'];
/** All a tutor account has: its screens and Settings. */
const FOR_TUTORS = [...TUTOR_ONLY, '/settings'];
const under = (path: string, list: string[]) => list.some((p) => path === p || path.startsWith(`${p}/`));

/** Where a person may be, given who they are; null means the path is fine. */
export function redirectFor(me: Me | null, path: string): string | null {
  // A parent's approval or change link, the full report and stopping an email open for anyone, signed in or not.
  if (['/consent/', '/parent/', '/report/', '/stop/'].some((p) => path.startsWith(p))) return null;
  if (!me) return SIGNED_OUT_PATHS.includes(path) ? null : '/';
  if (!me.onboarded) {
    if (me.student?.stage === 'waiting') return path === '/onboarding/waiting' ? null : '/onboarding/waiting';
    if (path === '/onboarding/waiting') return me.ageBand === 'student' ? '/onboarding/exams' : '/welcome';
    if (path === '/onboarding/setup' && me.ageBand !== 'adult') return '/onboarding/about';
    if (STUDENT_PATHS.includes(path) && me.ageBand !== 'student') return '/onboarding/about';
    return ONBOARDING_PATHS.includes(path) ? null : '/welcome';
  }
  if (me.role === 'tutor') return under(path, FOR_TUTORS) ? null : '/students';
  if (under(path, [...TUTOR_ONLY, '/admin']) && me.role !== 'admin') return '/today';
  if (me.student ? under(path, ADULT_ONLY) : under(path, STUDENT_ONLY)) return '/today';
  return ONBOARDING_PATHS.includes(path) || path === '/' ? '/today' : null;
}

export function App() {
  const path = usePath();
  const [state, setState] = useState<State>({ status: 'loading' });

  // Only the first load shows the loader, so only it waits the loader's minimum; later reloads
  // (after the age check or set-up) happen behind the current screen and should be quick.
  const load = useCallback(
    (first = false) =>
      (first ? atLeast(getMe()) : getMe())
        .then((me) => {
          if (me) adoptAppearance(me.id, me.appearance, (a) => api.updateSettings(a));
          setState({ status: 'ready', me });
        })
        .catch(() => setState({ status: 'error' })),
    [],
  );
  useEffect(() => void load(true), [load]);

  const me = state.status === 'ready' ? state.me : null;
  setAdminTab(me?.role === 'admin');
  const target = state.status === 'ready' ? redirectFor(me, path) : null;
  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target]);

  const signedOut = useCallback(() => setState({ status: 'ready', me: null }), []);

  // A student's finished test that couldn't be sent (no signal) goes as soon as the device is back online.
  const isStudent = Boolean(me?.student && me.onboarded);
  const userId = me?.id ?? null;
  // Set while rendering, not in an effect: the screens below send and keep tests in their own effects, which run first.
  setPendingUser(userId);
  useEffect(() => {
    if (!isStudent) return;
    const send = () => void sendPending();
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, [isStudent]);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error')
    return (
      <Failed
        onRetry={() => {
          setState({ status: 'loading' });
          void load(true);
        }}
      />
    );
  if (target) return null;

  // The background is the route's, as the design gives it; the landing page has its own photo.
  const art = !me && path === '/' ? null : artFor(path, Boolean(me?.student));
  return (
    <>
      <Backdrop art={art} />
      {screen()}
    </>
  );

  function screen() {
    const consent = match('/consent/:token', path);
    if (consent) return <Consent key={consent.token} token={consent.token!} />;
    const parent = match('/parent/:token', path);
    if (parent) return <ParentChange key={parent.token} token={parent.token!} />;
    const report = match('/report/:token', path);
    if (report) return <ReportPage key={report.token} token={report.token!} />;
    const stop = match('/stop/:token', path);
    if (stop) return <StopEmails key={stop.token} token={stop.token!} />;

    if (!me) {
      if (path === '/too-young') return <TooYoung />;
      return <Landing />;
    }

    if (!me.onboarded) {
      if (path === '/onboarding/about') return <About onSignedOut={signedOut} onAgeChecked={() => load()} />;
      if (path === '/onboarding/student') return <StudentHandoff />;
      if (path === '/onboarding/exams') return <StudentExams />;
      if (path === '/onboarding/subjects') return <StudentSubjects />;
      if (path === '/onboarding/parent') return <StudentParent me={me} onDone={() => load()} />;
      if (path === '/onboarding/waiting') return <StudentWaiting me={me} onApproved={() => load()} onSignedOut={signedOut} />;
      if (path === '/onboarding/setup') return <Setup onDone={() => load()} />;
      if (path === '/onboarding/tutor') return <TutorSignup me={me} onDone={() => load()} />;
      return <Welcome me={me} onSignOut={() => fetch('/auth/logout', { method: 'POST' }).then(() => (window.location.href = '/auth/google'))} />;
    }

    let params;
    if (me.role === 'admin') {
      if (path === '/admin') return <AdminOverviewScreen />;
      if (path === '/admin/users') return <AdminUsersScreen />;
      if ((params = match('/admin/users/:id', path))) return <AdminUserScreen key={params.id} id={params.id!} />;
      if ((params = match('/admin/people/:filter', path)) && isPeopleFilter(params.filter!)) return <AdminUsersScreen key={params.filter} filter={params.filter} />;
      if ((params = match('/admin/tests/:range', path)) && (params.range === 'week' || params.range === 'all'))
        return <AdminTestsScreen key={params.range} range={params.range} />;
      if ((params = match('/admin/test/:id', path))) return <AdminTestScreen key={params.id} id={params.id!} />;
      if ((params = match('/admin/emails/:kind', path)) && (params.kind === 'report' || params.kind === 'morning' || params.kind === 'evening'))
        return <AdminEmailsScreen key={params.kind} kind={params.kind} />;
    }
    if (me.role === 'tutor' || me.role === 'admin') {
      if ((params = match('/requests/:id', path))) return <TutorReview key={params.id} id={params.id!} />;
      if (path === '/requests') return <TutorRequests />;
      if ((params = match('/students/:id', path))) return <TutorStudentScreen key={params.id} id={params.id!} />;
      if (path === '/students' || me.role === 'tutor') {
        if (path === '/settings') return <Settings me={me} onSignedOut={signedOut} />;
        if (path === '/settings/appearance') return <AppearanceScreen me={me} />;
        return <TutorHome />;
      }
    }
    if (me.student) {
      if (path === '/my-tutor/add') return <AddTutor />;
      if (path === '/my-tutor') return <MyTutor />;
      if ((params = match('/test/:id/results', path))) return <StudentResults key={params.id} quizId={params.id!} />;
      if ((params = match('/test/:id/review', path))) return <StudentReview key={params.id} quizId={params.id!} />;
      if ((params = match('/test/:id', path))) return <StudentTest key={params.id} quizId={params.id!} />;
      if (path === '/history') return <StudentHistoryScreen />;
      if (path === '/extra') return <StudentExtra me={me} />;
    }
    if ((params = match('/quiz/:id/notes', path))) return <Notes key={params.id} quizId={params.id!} />;
    if ((params = match('/quiz/:id/results', path))) return <Results key={params.id} quizId={params.id!} />;
    if ((params = match('/quiz/:id', path))) return <Quiz key={params.id} quizId={params.id!} />;
    if (path === '/project') return <ProjectScreen />;
    if (path === '/project/hand-in') return <HandIn />;
    if ((params = match('/project/:id/share', path))) return <Share key={params.id} id={params.id!} />;
    if (path === '/progress') return <ProgressScreen />;
    if (path === '/settings') return <Settings me={me} onSignedOut={signedOut} />;
    if (path === '/settings/appearance') return <AppearanceScreen me={me} />;
    return me.student ? <StudentToday /> : <Today me={me} />;
  }
}
