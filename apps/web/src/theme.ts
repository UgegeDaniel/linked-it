// Themes, from the design's Themes and Appearance screens: thirteen themes, each light and dark.
// Every colour in the app comes from these, as CSS custom properties set on <html>.

export type ThemeId = 'ember' | 'royal' | 'bordeaux' | 'graphite' | 'forest' | 'midnight' | 'sky' | 'coastal' | 'coffee' | 'lavender' | 'adire' | 'contrast' | 'paper';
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
  /** The accent button's outline: the accent itself, except where a pale accent needs a dark edge to show. */
  accentEdge: string;
  ringA: string;
  ringB: string;
  tint: string;
  tintInk: string;
}

export const THEMES: Record<ThemeId, { name: string; line: string; light: Palette; dark: Palette }> = {
  ember: {
    name: 'Ember',
    line: 'Deep teal and burnt orange (default)',
    light: { bg: '#F5F1EA', surface: '#FFFFFF', soft: '#EFE8DD', border: '#E6DED2', text: '#0A0F14', muted: '#5C6B6E', primary: '#0F3D3E', onPrimary: '#FFFFFF', accent: '#B4561B', onAccent: '#FFFFFF', accentEdge: '#B4561B', ringA: '#C6601F', ringB: '#2E6F73', tint: '#E3EFEF', tintInk: '#0F3D3E' },
    dark: { bg: '#0A0F14', surface: '#121B22', soft: '#1A262E', border: '#26353F', text: '#F3EDE4', muted: '#A9C4C6', primary: '#7FB3B8', onPrimary: '#0A0F14', accent: '#E07A3A', onAccent: '#0A0F14', accentEdge: '#E07A3A', ringA: '#E07A3A', ringB: '#7FB3B8', tint: '#173338', tintInk: '#CFE6E8' },
  },
  royal: {
    name: 'Royal',
    line: 'Royal blue with energy orange',
    light: { bg: '#F1F8FC', surface: '#FFFFFF', soft: '#E3EEF8', border: '#D3E2F0', text: '#031273', muted: '#4A5585', primary: '#0504AA', onPrimary: '#FFFFFF', accent: '#D33C00', onAccent: '#FFFFFF', accentEdge: '#D33C00', ringA: '#FF4800', ringB: '#0504AA', tint: '#E2E7FF', tintInk: '#0504AA' },
    dark: { bg: '#020A45', surface: '#0A1663', soft: '#122077', border: '#24338C', text: '#EAF6FB', muted: '#AEB9EC', primary: '#7D93FF', onPrimary: '#020A45', accent: '#F59E0B', onAccent: '#020A45', accentEdge: '#F59E0B', ringA: '#F59E0B', ringB: '#7D93FF', tint: '#1A2A86', tintInk: '#D7F2FA' },
  },
  bordeaux: {
    name: 'Bordeaux',
    line: 'Wine red, bottle green and cream',
    light: { bg: '#FBF3EA', surface: '#FFFFFF', soft: '#F3E6D6', border: '#EAD8C4', text: '#2A0A0E', muted: '#6E5A56', primary: '#0F3D3A', onPrimary: '#FFFFFF', accent: '#6C151E', onAccent: '#F5DABF', accentEdge: '#6C151E', ringA: '#6C151E', ringB: '#0F3D3A', tint: '#E6EFEC', tintInk: '#0F3D3A' },
    dark: { bg: '#160809', surface: '#231112', soft: '#2E1818', border: '#432726', text: '#F5DABF', muted: '#CDB39F', primary: '#5FB3A6', onPrimary: '#160809', accent: '#E0707B', onAccent: '#160809', accentEdge: '#E0707B', ringA: '#D9555F', ringB: '#5FB3A6', tint: '#1D3330', tintInk: '#CDEBE5' },
  },
  graphite: {
    name: 'Graphite',
    line: 'Charcoal greys with leather brown',
    light: { bg: '#EFEDEB', surface: '#FFFFFF', soft: '#E4E0DD', border: '#D6D1CD', text: '#242323', muted: '#5F5B58', primary: '#242323', onPrimary: '#FFFFFF', accent: '#795238', onAccent: '#FFFFFF', accentEdge: '#795238', ringA: '#795238', ringB: '#525254', tint: '#EAE2DB', tintInk: '#4E3424' },
    dark: { bg: '#1A1919', surface: '#242323', soft: '#2E2D2D', border: '#3B3A3A', text: '#ECE8E5', muted: '#AEA7A3', primary: '#D9D4D0', onPrimary: '#1A1919', accent: '#C08A63', onAccent: '#1A1919', accentEdge: '#C08A63', ringA: '#C08A63', ringB: '#959595', tint: '#3A302A', tintInk: '#E7D3C3' },
  },
  forest: {
    name: 'Forest',
    line: 'Pine, sage and pale moss',
    light: { bg: '#EEF4E6', surface: '#FFFFFF', soft: '#E2ECD7', border: '#D1DFC4', text: '#0F2A1D', muted: '#4A5E50', primary: '#0F2A1D', onPrimary: '#FFFFFF', accent: '#375534', onAccent: '#FFFFFF', accentEdge: '#375534', ringA: '#375534', ringB: '#6B9071', tint: '#DCEBD3', tintInk: '#1E3B24' },
    dark: { bg: '#08140E', surface: '#0F2119', soft: '#162C21', border: '#24402F', text: '#E3EED4', muted: '#AEC3B0', primary: '#AEC3B0', onPrimary: '#08140E', accent: '#8DBF7A', onAccent: '#08140E', accentEdge: '#8DBF7A', ringA: '#8DBF7A', ringB: '#6B9071', tint: '#1C3527', tintInk: '#D3E8C7' },
  },
  midnight: {
    name: 'Midnight Gold',
    line: 'Navy with gold',
    light: { bg: '#F4F5F7', surface: '#FFFFFF', soft: '#E9EBEF', border: '#D9DDE5', text: '#14213D', muted: '#4A5470', primary: '#14213D', onPrimary: '#FFFFFF', accent: '#FCA311', onAccent: '#14213D', accentEdge: '#14213D', ringA: '#B06F00', ringB: '#14213D', tint: '#FDF0D5', tintInk: '#6B4500' },
    dark: { bg: '#0B1226', surface: '#14213D', soft: '#1B2A4A', border: '#2A3A5E', text: '#E5E5E5', muted: '#A9B3CC', primary: '#FCA311', onPrimary: '#14213D', accent: '#FFD27A', onAccent: '#14213D', accentEdge: '#FFD27A', ringA: '#FCA311', ringB: '#E5E5E5', tint: '#3A2E10', tintInk: '#FFE2A8' },
  },
  sky: {
    name: 'Sky',
    line: 'Ocean blues, light and airy',
    light: { bg: '#EEF7FC', surface: '#FFFFFF', soft: '#E1F2FA', border: '#CDE6F3', text: '#04202E', muted: '#3E5C6B', primary: '#0F5E83', onPrimary: '#FFFFFF', accent: '#B8501F', onAccent: '#FFFFFF', accentEdge: '#B8501F', ringA: '#1786B4', ringB: '#0A3C55', tint: '#DDF0FA', tintInk: '#0A3C55' },
    dark: { bg: '#04202E', surface: '#0A2C3E', soft: '#0F3A50', border: '#1C4C66', text: '#E1F2FA', muted: '#98D5EE', primary: '#4FB3DA', onPrimary: '#04202E', accent: '#F0A46A', onAccent: '#04202E', accentEdge: '#F0A46A', ringA: '#4FB3DA', ringB: '#98D5EE', tint: '#0F4A66', tintInk: '#E1F2FA' },
  },
  coastal: {
    name: 'Coastal',
    line: 'Deep sea teal with coral red',
    light: { bg: '#F1F2F0', surface: '#FFFFFF', soft: '#E6E8E5', border: '#D6DAD6', text: '#0E2931', muted: '#4A5D60', primary: '#12484C', onPrimary: '#FFFFFF', accent: '#861211', onAccent: '#FFFFFF', accentEdge: '#861211', ringA: '#861211', ringB: '#2B7574', tint: '#DDEBEA', tintInk: '#12484C' },
    dark: { bg: '#0A1E24', surface: '#0E2931', soft: '#12363E', border: '#1E4A52', text: '#E2E2E0', muted: '#A7BFC0', primary: '#5FA9A8', onPrimary: '#0A1E24', accent: '#E0605E', onAccent: '#0A1E24', accentEdge: '#E0605E', ringA: '#E0605E', ringB: '#5FA9A8', tint: '#173D44', tintInk: '#CFE5E4' },
  },
  coffee: {
    name: 'Coffee',
    line: 'Espresso, mocha and cream',
    light: { bg: '#F6F0E8', surface: '#FFFFFF', soft: '#EDE3D6', border: '#E0D3C2', text: '#2B1013', muted: '#6A5550', primary: '#561C24', onPrimary: '#FFFFFF', accent: '#8A5C33', onAccent: '#FFFFFF', accentEdge: '#8A5C33', ringA: '#561C24', ringB: '#8A5C33', tint: '#F0E4D6', tintInk: '#561C24' },
    dark: { bg: '#1A0D0F', surface: '#261517', soft: '#321C1F', border: '#47292C', text: '#E8D8C4', muted: '#C7B7A3', primary: '#C7B7A3', onPrimary: '#1A0D0F', accent: '#D49A6A', onAccent: '#1A0D0F', accentEdge: '#D49A6A', ringA: '#C46A6A', ringB: '#C7B7A3', tint: '#3A2420', tintInk: '#E8D8C4' },
  },
  lavender: {
    name: 'Lavender Dusk',
    line: 'Night blue, plum and periwinkle',
    light: { bg: '#F6F3F8', surface: '#FFFFFF', soft: '#EFE7F2', border: '#E2D6E8', text: '#0E1B48', muted: '#54587A', primary: '#0E1B48', onPrimary: '#FFFFFF', accent: '#8A4F7D', onAccent: '#FFFFFF', accentEdge: '#8A4F7D', ringA: '#9C5A8E', ringB: '#4E6FA0', tint: '#F2E3EE', tintInk: '#5E2F55' },
    dark: { bg: '#0A1233', surface: '#121C45', soft: '#1A2654', border: '#2A3768', text: '#E9E2F0', muted: '#B7B9DA', primary: '#87A7D0', onPrimary: '#0A1233', accent: '#C18DB4', onAccent: '#0A1233', accentEdge: '#C18DB4', ringA: '#C18DB4', ringB: '#87A7D0', tint: '#2A2350', tintInk: '#E2CAD8' },
  },
  adire: {
    name: 'Adire Indigo',
    line: 'Indigo cloth with kola orange',
    light: { bg: '#F4F1EA', surface: '#FFFFFF', soft: '#EAE7F2', border: '#DAD6E6', text: '#111A44', muted: '#4C5378', primary: '#1B2A6B', onPrimary: '#FFFFFF', accent: '#B5591A', onAccent: '#FFFFFF', accentEdge: '#B5591A', ringA: '#C2621C', ringB: '#1B2A6B', tint: '#E4E7F5', tintInk: '#1B2A6B' },
    dark: { bg: '#0B1230', surface: '#121B45', soft: '#1A2558', border: '#2A3670', text: '#F4F1EA', muted: '#B4BCE0', primary: '#8E9FE6', onPrimary: '#0B1230', accent: '#E8893F', onAccent: '#0B1230', accentEdge: '#E8893F', ringA: '#E8893F', ringB: '#8E9FE6', tint: '#1F2B66', tintInk: '#E4E7F5' },
  },
  contrast: {
    name: 'High Contrast',
    line: 'Black, white and yellow, for bright sun',
    light: { bg: '#FFFFFF', surface: '#FFFFFF', soft: '#F0F0F0', border: '#000000', text: '#000000', muted: '#333333', primary: '#000000', onPrimary: '#FFFFFF', accent: '#FFD600', onAccent: '#000000', accentEdge: '#000000', ringA: '#000000', ringB: '#7A6100', tint: '#FFF3A0', tintInk: '#000000' },
    dark: { bg: '#000000', surface: '#0A0A0A', soft: '#1A1A1A', border: '#FFFFFF', text: '#FFFFFF', muted: '#E0E0E0', primary: '#FFD600', onPrimary: '#000000', accent: '#FFFFFF', onAccent: '#000000', accentEdge: '#FFFFFF', ringA: '#FFD600', ringB: '#FFFFFF', tint: '#333000', tintInk: '#FFF3A0' },
  },
  paper: {
    name: 'Paper',
    line: 'Low-glare sepia for long reading',
    light: { bg: '#F3EAD8', surface: '#FBF6EC', soft: '#EADFC9', border: '#DCCFB6', text: '#2B2620', muted: '#5E554A', primary: '#2B2620', onPrimary: '#FBF6EC', accent: '#9C4A1A', onAccent: '#FFFFFF', accentEdge: '#9C4A1A', ringA: '#9C4A1A', ringB: '#5E554A', tint: '#EBD9C2', tintInk: '#5A2A0E' },
    dark: { bg: '#1E1B17', surface: '#28241F', soft: '#322D27', border: '#433C34', text: '#EDE3D0', muted: '#BFB4A2', primary: '#EDE3D0', onPrimary: '#1E1B17', accent: '#D98A55', onAccent: '#1E1B17', accentEdge: '#D98A55', ringA: '#D98A55', ringB: '#BFB4A2', tint: '#3A2E24', tintInk: '#EFD9C3' },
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
