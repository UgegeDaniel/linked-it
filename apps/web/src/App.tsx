import { useCallback, useEffect, useState } from 'react';
import { api, getMe, type Me } from './api';
import { AppearanceScreen } from './screens/Appearance';
import { adoptAppearance } from './theme';
import { match, navigate, usePath } from './router';
import { Notes, ProgressScreen, Quiz, Results, Today } from './screens/Learn';
import { HandIn, ProjectScreen, Share } from './screens/Project';
import { Settings } from './screens/Settings';
import { About, Landing, Setup, StudentHandoff, TooYoung, Welcome } from './screens/SignUp';
import { Failed, Loading } from './ui';
import { atLeast } from './useLoad';

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; me: Me | null };

const SIGNED_OUT_PATHS = ['/', '/too-young', '/onboarding/student'];
const ONBOARDING_PATHS = ['/welcome', '/onboarding/about', '/onboarding/student', '/onboarding/setup'];

/** Where a person may be, given who they are; null means the path is fine. */
export function redirectFor(me: Me | null, path: string): string | null {
  if (!me) return SIGNED_OUT_PATHS.includes(path) ? null : '/';
  if (!me.onboarded) {
    if (path === '/onboarding/setup' && me.ageBand !== 'adult') return '/onboarding/about';
    return ONBOARDING_PATHS.includes(path) ? null : '/welcome';
  }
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
  const target = state.status === 'ready' ? redirectFor(me, path) : null;
  useEffect(() => {
    if (target) navigate(target, { replace: true });
  }, [target]);

  const signedOut = useCallback(() => setState({ status: 'ready', me: null }), []);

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

  if (!me) {
    if (path === '/too-young') return <TooYoung />;
    if (path === '/onboarding/student') return <StudentHandoff onSignedOut={signedOut} />;
    return <Landing />;
  }

  if (!me.onboarded) {
    if (path === '/onboarding/about') return <About onSignedOut={signedOut} onAgeChecked={() => load()} />;
    if (path === '/onboarding/student') return <StudentHandoff onSignedOut={signedOut} />;
    if (path === '/onboarding/setup') return <Setup onDone={() => load()} />;
    return <Welcome me={me} onSignOut={() => fetch('/auth/logout', { method: 'POST' }).then(() => (window.location.href = '/auth/google'))} />;
  }

  let params;
  if ((params = match('/quiz/:id/notes', path))) return <Notes key={params.id} quizId={params.id!} />;
  if ((params = match('/quiz/:id/results', path))) return <Results key={params.id} quizId={params.id!} />;
  if ((params = match('/quiz/:id', path))) return <Quiz key={params.id} quizId={params.id!} />;
  if (path === '/project') return <ProjectScreen />;
  if (path === '/project/hand-in') return <HandIn />;
  if ((params = match('/project/:id/share', path))) return <Share key={params.id} id={params.id!} />;
  if (path === '/progress') return <ProgressScreen />;
  if (path === '/settings') return <Settings me={me} onSignedOut={signedOut} />;
  if (path === '/settings/appearance') return <AppearanceScreen me={me} />;
  return <Today me={me} />;
}
