import { useEffect, useReducer, useRef, useState, type KeyboardEvent } from 'react';
import { api, type Me } from '../api';
import { Link } from '../router';
import { applyAppearance, currentAppearance, lookFor, markUnsaved, THEME_IDS, THEMES, type Appearance as Choice, type Mode } from '../theme';
import { Icon } from '../ui';

const MODES: [Mode, string][] = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['system', 'Automatic'],
];

/** "Ember, light": the Settings row's summary of the current look. */
export function appearanceSummary(a: Choice = currentAppearance()): string {
  const mode = MODES.find(([k]) => k === a.mode)![1].toLowerCase();
  return `${THEMES[a.theme].name}, ${mode}`;
}

/** 13a Appearance: theme and light or dark, applied at once and saved to the account. */
export function AppearanceScreen({ me }: { me: Me }) {
  const [choice, setChoice] = useState(currentAppearance);
  const [status, setStatus] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);
  const look = lookFor(choice.mode);
  // On Automatic, redraw when the phone switches between light and dark.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    media?.addEventListener('change', redraw);
    return () => media?.removeEventListener('change', redraw);
  }, []);

  function pick(next: Choice) {
    setChoice(next);
    applyAppearance(next);
    setStatus(null);
    markUnsaved(me.id);
    const mine = ++latest.current;
    // In order, one at a time, so the account ends on the last choice made.
    queue.current = queue.current.then(async () => {
      try {
        await api.updateSettings(next);
        if (mine === latest.current) markUnsaved(null);
      } catch {
        if (mine !== latest.current) return;
        setStatus('Couldn’t save that to your account, so other devices won’t see it yet. Please try again.');
      }
    });
  }

  const first = me.name.split(' ')[0] || me.name;

  return (
    <div className="screen">
      <div className="row" style={{ padding: '22px 20px 4px', gap: 12 }}>
        <Link to="/settings" className="icon-btn" aria-label="Back to settings">
          <Icon.back />
        </Link>
        <span className="label muted" style={{ fontSize: 14 }}>
          Settings
        </span>
      </div>
      <div className="body" style={{ paddingTop: 6 }}>
        <h1 className="h1" style={{ fontSize: 27 }}>
          Appearance
        </h1>

        <div className="card look-preview" aria-label="Preview">
          <div className="row" style={{ gap: 10 }}>
            <Rings />
            <div style={{ fontWeight: 800, fontSize: 16 }}>linkedIt</div>
            <span className="pill" style={{ marginLeft: 'auto' }}>
              5 days
            </span>
          </div>
          <div className="look-panel">
            <div style={{ fontSize: 14.5, fontWeight: 800 }}>Good morning, {first}</div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
              12 questions in 12 minutes
            </div>
          </div>
          <div className="row" style={{ gap: 8 }} aria-hidden="true">
            <span className="look-btn" style={{ background: 'var(--primary)', color: 'var(--on-primary)' }}>
              Continue
            </span>
            <span className="look-btn accent" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>
              Start the quiz
            </span>
          </div>
        </div>

        <h2 className="look-heading">
          <span id="theme-label">Theme</span>
          <span className="look-current">{THEMES[choice.theme].line}</span>
        </h2>
        <div role="radiogroup" aria-labelledby="theme-label" className="look-themes" onKeyDown={arrows}>
          {THEME_IDS.map((id) => {
            const t = THEMES[id];
            const v = t[look];
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={choice.theme === id}
                tabIndex={choice.theme === id ? 0 : -1}
                className="look-theme"
                aria-label={`${t.name}: ${t.line}`}
                onClick={() => pick({ ...choice, theme: id })}
              >
                <span className="look-swatches" aria-hidden="true">
                  <span style={{ background: v.bg }} />
                  <span style={{ background: v.primary }} />
                  <span style={{ background: v.accent }} />
                  <span style={{ background: v.ringB }} />
                </span>
                <span className="look-name">
                  {t.name}
                  {choice.theme === id && <Icon.check />}
                </span>
              </button>
            );
          })}
        </div>

        <h2 className="look-heading" id="mode-label">
          Mode
        </h2>
        <div role="radiogroup" aria-labelledby="mode-label" className="look-modes" onKeyDown={arrows}>
          {MODES.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={choice.mode === k} tabIndex={choice.mode === k ? 0 : -1} onClick={() => pick({ ...choice, mode: k })}>
              {label}
            </button>
          ))}
        </div>

        <p className="small muted" style={{ lineHeight: 1.5, margin: 0 }}>
          {choice.mode === 'system' ? `Automatic follows your phone setting, which is ${look} right now. ` : ''}
          Changes every screen and the logo. Saved to your account, so it follows you to other devices.
        </p>
        <p className="small error" role="status" aria-live="polite" style={{ minHeight: 18, margin: 0 }}>
          {status}
        </p>
      </div>
    </div>
  );
}

/** Radio-group keys: the arrow keys move to the next or previous option and choose it, wrapping round. */
function arrows(e: KeyboardEvent<HTMLDivElement>) {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!step) return;
  const options = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const at = options.indexOf(document.activeElement as HTMLButtonElement);
  if (at === -1) return;
  e.preventDefault();
  const next = options[(at + step + options.length) % options.length]!;
  next.focus();
  next.click();
}

/** The two linked rings, in the theme's ring colours. */
function Rings() {
  return (
    <svg width="52" height="34" viewBox="-26.2 -17.2 52.5 34.5" aria-hidden="true">
      <circle cx="-9" cy="0" r="13" fill="none" stroke="var(--ring-a)" strokeWidth="4" />
      <circle cx="9" cy="0" r="13" fill="none" stroke="var(--ring-b)" strokeWidth="4" />
      <path d="M -3.3 -11.7 A 13 13 0 0 1 3.1 -4.9" fill="none" stroke="var(--ring-a)" strokeWidth="4" />
    </svg>
  );
}
