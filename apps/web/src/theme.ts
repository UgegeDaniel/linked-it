// Themes, from the design's Themes and Appearance screens: thirteen themes, each light and dark.
// Every colour in the app comes from these, as CSS custom properties set on <html>.

import { DEFAULT_THEME, THEME_IDS, THEMES, type ThemeId } from '@linkedit/core';

export { DEFAULT_THEME, THEME_IDS, THEMES, type ThemeId };
export type Mode = 'light' | 'dark' | 'system';
export type Look = 'light' | 'dark';

export const DEFAULT_MODE: Mode = 'light';

/** `a` mixed with `b`: share 0 is all `a`, 1 is all `b`. */
function mix(a: string, b: string, share: number): string {
  const n = (h: string) => [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [n(a), n(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * share).toString(16).padStart(2, '0')).join('')}`;
}

/** Every CSS custom property for one theme and look, the design's colours plus a few made from them. */
export function themeVars(theme: ThemeId, look: Look): Record<string, string> {
  const p = THEMES[theme][look];
  const d = THEMES[theme].dark;
  const dark = look === 'dark';
  // The "hero" surfaces (today's quiz, the landing, the loader, the timer): ink in light, a tinted card
  // in dark. They are dark in both looks, so what sits on them takes the dark palette's colours.
  const hero = dark ? mix(p.surface, p.primary, 0.14) : p.text;
  const onHero = dark ? p.text : p.bg;
  return {
    '--bg': p.bg,
    '--surface': p.surface,
    '--soft': p.soft,
    '--border': p.border,
    '--text': p.text,
    '--muted': p.muted,
    '--primary': p.primary,
    '--on-primary': p.onPrimary,
    '--accent': p.accent,
    '--on-accent': p.onAccent,
    '--accent-edge': p.accentEdge,
    '--ring-a': p.ringA,
    '--ring-b': p.ringB,
    '--tint': p.tint,
    '--tint-ink': p.tintInk,
    '--bg-2': mix(p.bg, p.surface, 0.5),
    '--text-2': mix(p.text, p.muted, 0.45),
    '--control': mix(p.border, p.muted, 0.4),
    '--selected': mix(p.surface, p.ringB, dark ? 0.16 : 0.06),
    '--warn-bg': mix(p.surface, p.accent, dark ? 0.2 : 0.12),
    '--warn-ink': dark ? mix(p.accent, p.text, 0.35) : mix(p.accent, p.text, 0.25),
    '--danger': dark ? '#FF8A7A' : '#9B2C1C',
    '--hero': hero,
    '--hero-2': mix(hero, d.primary, 0.18),
    '--on-hero': onHero,
    '--on-hero-muted': mix(onHero, hero, 0.3),
    '--hero-primary': d.primary,
    '--hero-accent': d.accent,
    '--hero-on-accent': d.onAccent,
    '--hero-accent-edge': d.accentEdge,
    '--hero-ring-a': d.ringA,
    '--hero-ring-b': d.ringB,
    '--hero-subject-3': mix(d.ringB, onHero, 0.45),
    '--hero-warn-ink': mix(d.accent, onHero, 0.35),
    '--subject-3': mix(p.ringB, p.bg, 0.45),
    '--knob': dark ? p.text : '#FFFFFF',
  };
}

const STORE_KEY = 'linkedit-look';
/** Set while a choice made here hasn't reached the account, so the account's older one doesn't undo it. */
const UNSAVED_KEY = 'linkedit-look-unsaved';
/** The resolved colours, read by the script in index.html to paint the first frame. */
const VARS_KEY = 'linkedit-vars';

export interface Appearance {
  theme: ThemeId;
  mode: Mode;
}

function systemLook(): Look {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function lookFor(mode: Mode): Look {
  return mode === 'system' ? systemLook() : mode;
}

let current: Appearance = { theme: DEFAULT_THEME, mode: DEFAULT_MODE };

/** Sets every colour on the page, and remembers the choice on this device so the next visit opens in it. */
export function applyAppearance(next: Appearance) {
  current = next;
  const look = lookFor(next.mode);
  const root = document.documentElement;
  const vars = themeVars(next.theme, look);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.style.colorScheme = look;
  root.dataset.look = look;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[next.theme][look].bg);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
    localStorage.setItem(VARS_KEY, JSON.stringify({ look, vars }));
  } catch {
    // Private browsing: the theme still applies, it just isn't remembered here.
  }
}

export function currentAppearance(): Appearance {
  return current;
}

function valid(a: Partial<Appearance> | null | undefined): Appearance {
  return {
    theme: a?.theme && Object.hasOwn(THEMES, a.theme) ? a.theme : DEFAULT_THEME,
    mode: a?.mode === 'light' || a?.mode === 'dark' || a?.mode === 'system' ? a.mode : DEFAULT_MODE,
  };
}

/** On start: the last choice made on this device, and follow the phone's light or dark setting when on Automatic. */
export function startAppearance() {
  let saved: Partial<Appearance> | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
  } catch {
    saved = null;
  }
  applyAppearance(valid(saved));
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (current.mode === 'system') applyAppearance(current);
  });
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not remembered on this device; nothing else depends on it.
  }
}

/** Marks whose choice on this device still has to be saved to their account (null: nobody's). */
export function markUnsaved(userId: string | null) {
  store(UNSAVED_KEY, userId);
}

/** Only that person's own unsaved choice counts, so it never lands on someone else's account. */
function hasUnsaved(userId: string): boolean {
  try {
    return localStorage.getItem(UNSAVED_KEY) === userId;
  } catch {
    return false;
  }
}

/**
 * At sign-in: the account's choice wins over this device's, so it follows the learner, unless a
 * choice made here never reached the account. Then this device's is kept, and `save` sends it.
 */
export function adoptAppearance(userId: string, a: Partial<Appearance> | null | undefined, save: (a: Appearance) => Promise<unknown>) {
  if (!a) return;
  if (hasUnsaved(userId)) {
    const mine = current;
    void save(mine).then(
      () => {
        if (current === mine) markUnsaved(null);
      },
      () => undefined,
    );
    return;
  }
  const next = valid(a);
  if (next.theme !== current.theme || next.mode !== current.mode) applyAppearance(next);
}
