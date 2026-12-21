import { describe, expect, it } from 'vitest';
import { THEME_IDS, themeVars } from './theme';

describe('themes', () => {
  it('has the thirteen themes from the design, Ember first', () => {
    expect(THEME_IDS).toHaveLength(13);
    expect(THEME_IDS[0]).toBe('ember');
  });

  it('gives every theme and look a full set of colours', () => {
    const names = Object.keys(themeVars('ember', 'light'));
    for (const id of THEME_IDS) {
      for (const look of ['light', 'dark'] as const) {
        const vars = themeVars(id, look);
        expect(Object.keys(vars)).toEqual(names);
        for (const value of Object.values(vars)) expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('outlines the pale accent where the design asks for it', () => {
    expect(themeVars('midnight', 'light')['--accent-edge']).toBe('#14213D');
    expect(themeVars('contrast', 'light')['--accent-edge']).toBe('#000000');
    expect(themeVars('ember', 'light')['--accent-edge']).toBe(themeVars('ember', 'light')['--accent']);
  });
});
