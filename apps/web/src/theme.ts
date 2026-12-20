// Themes, from the design's Themes and Appearance screens: five themes, each light and dark.
// Every colour in the app comes from these, as CSS custom properties set on <html>.

export type ThemeId = 'ember' | 'royal' | 'bordeaux' | 'graphite' | 'forest';
export type Mode = 'light' | 'dark' | 'system';
export type Look = 'light' | 'dark';

interface Palette {
  bg: string;
  surface: string;
  soft: string;
  border: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  accent: string;
  onAccent: string;
  ringA: string;
  ringB: string;
  tint: string;
  tintInk: string;
}

export const THEMES: Record<ThemeId, { name: string; line: string; light: Palette; dark: Palette }> = {
  ember: {
    name: 'Ember',
    line: 'Deep teal and burnt orange (default)',
    light: { bg: '#F5F1EA', surface: '#FFFFFF', soft: '#EFE8DD', border: '#E6DED2', text: '#0A0F14', muted: '#5C6B6E', primary: '#0F3D3E', onPrimary: '#FFFFFF', accent: '#B4561B', onAccent: '#FFFFFF', ringA: '#C6601F', ringB: '#2E6F73', tint: '#E3EFEF', tintInk: '#0F3D3E' },
    dark: { bg: '#0A0F14', surface: '#121B22', soft: '#1A262E', border: '#26353F', text: '#F3EDE4', muted: '#A9C4C6', primary: '#7FB3B8', onPrimary: '#0A0F14', accent: '#E07A3A', onAccent: '#0A0F14', ringA: '#E07A3A', ringB: '#7FB3B8', tint: '#173338', tintInk: '#CFE6E8' },
  },
  royal: {
    name: 'Royal',
    line: 'Royal blue with energy orange',
    light: { bg: '#F1F8FC', surface: '#FFFFFF', soft: '#E3EEF8', border: '#D3E2F0', text: '#031273', muted: '#4A5585', primary: '#0504AA', onPrimary: '#FFFFFF', accent: '#D33C00', onAccent: '#FFFFFF', ringA: '#FF4800', ringB: '#0504AA', tint: '#E2E7FF', tintInk: '#0504AA' },
    dark: { bg: '#020A45', surface: '#0A1663', soft: '#122077', border: '#24338C', text: '#EAF6FB', muted: '#AEB9EC', primary: '#7D93FF', onPrimary: '#020A45', accent: '#F59E0B', onAccent: '#020A45', ringA: '#F59E0B', ringB: '#7D93FF', tint: '#1A2A86', tintInk: '#D7F2FA' },
  },
  bordeaux: {
    name: 'Bordeaux',
    line: 'Wine red, bottle green and cream',
    light: { bg: '#FBF3EA', surface: '#FFFFFF', soft: '#F3E6D6', border: '#EAD8C4', text: '#2A0A0E', muted: '#6E5A56', primary: '#0F3D3A', onPrimary: '#FFFFFF', accent: '#6C151E', onAccent: '#F5DABF', ringA: '#6C151E', ringB: '#0F3D3A', tint: '#E6EFEC', tintInk: '#0F3D3A' },
    dark: { bg: '#160809', surface: '#231112', soft: '#2E1818', border: '#432726', text: '#F5DABF', muted: '#CDB39F', primary: '#5FB3A6', onPrimary: '#160809', accent: '#E0707B', onAccent: '#160809', ringA: '#D9555F', ringB: '#5FB3A6', tint: '#1D3330', tintInk: '#CDEBE5' },
  },
  graphite: {
    name: 'Graphite',
    line: 'Charcoal greys with leather brown',
    light: { bg: '#EFEDEB', surface: '#FFFFFF', soft: '#E4E0DD', border: '#D6D1CD', text: '#242323', muted: '#5F5B58', primary: '#242323', onPrimary: '#FFFFFF', accent: '#795238', onAccent: '#FFFFFF', ringA: '#795238', ringB: '#525254', tint: '#EAE2DB', tintInk: '#4E3424' },
    dark: { bg: '#1A1919', surface: '#242323', soft: '#2E2D2D', border: '#3B3A3A', text: '#ECE8E5', muted: '#AEA7A3', primary: '#D9D4D0', onPrimary: '#1A1919', accent: '#C08A63', onAccent: '#1A1919', ringA: '#C08A63', ringB: '#959595', tint: '#3A302A', tintInk: '#E7D3C3' },
  },
  forest: {
    name: 'Forest',
    line: 'Pine, sage and pale moss',
    light: { bg: '#EEF4E6', surface: '#FFFFFF', soft: '#E2ECD7', border: '#D1DFC4', text: '#0F2A1D', muted: '#4A5E50', primary: '#0F2A1D', onPrimary: '#FFFFFF', accent: '#375534', onAccent: '#FFFFFF', ringA: '#375534', ringB: '#6B9071', tint: '#DCEBD3', tintInk: '#1E3B24' },
    dark: { bg: '#08140E', surface: '#0F2119', soft: '#162C21', border: '#24402F', text: '#E3EED4', muted: '#AEC3B0', primary: '#AEC3B0', onPrimary: '#08140E', accent: '#8DBF7A', onAccent: '#08140E', ringA: '#8DBF7A', ringB: '#6B9071', tint: '#1C3527', tintInk: '#D3E8C7' },
  },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];
export const DEFAULT_THEME: ThemeId = 'ember';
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
