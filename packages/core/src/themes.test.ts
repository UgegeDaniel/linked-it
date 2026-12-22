import { describe, expect, it } from 'vitest';
import { emailPalette, THEME_IDS, THEMES } from './themes.js';

describe('themes', () => {
  it('gives an email the light palette of the learner’s theme', () => {
    expect(emailPalette('midnight').primary).toBe('#14213D');
  });

  it('falls back to Ember for a theme it doesn’t know', () => {
    expect(emailPalette('nope')).toEqual(THEMES.ember.light);
    expect(emailPalette(undefined)).toEqual(THEMES.ember.light);
  });

  it('has a full colour for every theme’s light ground and primary', () => {
    expect(THEME_IDS).toHaveLength(13);
    for (const id of THEME_IDS) {
      expect(THEMES[id].light.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(THEMES[id].light.bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});
