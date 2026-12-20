import { describe, expect, it } from 'vitest';
import type { Me } from './api';
import { redirectFor } from './App';
import { match } from './router';
import { parseDateOfBirth } from './screens/SignUp';

const me = (over: Partial<Me> = {}): Me => ({
  id: 'u1',
  email: 'learner@example.test',
  name: 'Test Learner',
  pictureUrl: null,
  role: 'learner',
  ageBand: null,
  onboarded: false,
  joinedAt: '2026-12-01T09:00:00.000Z',
  age: null,
  appearance: null,
  ...over,
});

describe('redirectFor', () => {
  it('sends signed-out visitors to the landing page', () => {
    expect(redirectFor(null, '/today')).toBe('/');
    expect(redirectFor(null, '/')).toBeNull();
  });
  it('keeps new accounts in sign-up', () => {
    expect(redirectFor(me(), '/today')).toBe('/welcome');
    expect(redirectFor(me(), '/onboarding/about')).toBeNull();
  });
  it('only lets adults whose age was checked reach set-up', () => {
    expect(redirectFor(me(), '/onboarding/setup')).toBe('/onboarding/about');
    expect(redirectFor(me({ ageBand: 'adult' }), '/onboarding/setup')).toBeNull();
  });
  it('takes set-up learners past sign-up to Today', () => {
    const done = me({ ageBand: 'adult', onboarded: true });
    expect(redirectFor(done, '/')).toBe('/today');
    expect(redirectFor(done, '/welcome')).toBe('/today');
    expect(redirectFor(done, '/progress')).toBeNull();
  });
});

describe('match', () => {
  it('reads params from a path', () => {
    expect(match('/quiz/:id/notes', '/quiz/abc/notes')).toEqual({ id: 'abc' });
  });
  it('rejects other paths', () => {
    expect(match('/quiz/:id', '/quiz/abc/notes')).toBeNull();
    expect(match('/quiz/:id', '/progress')).toBeNull();
  });
});

describe('parseDateOfBirth', () => {
  const today = new Date(Date.UTC(2026, 11, 19));
  it('accepts a real date', () => {
    expect(parseDateOfBirth('14', '06', '1994', today)).toEqual({ date: '1994-06-14' });
  });
  it('rejects dates that do not exist', () => {
    expect(parseDateOfBirth('31', '02', '2000', today)).toHaveProperty('error');
  });
  it('rejects the future, blanks and short years', () => {
    expect(parseDateOfBirth('1', '1', '2030', today)).toHaveProperty('error');
    expect(parseDateOfBirth('', '1', '2000', today)).toHaveProperty('error');
    expect(parseDateOfBirth('1', '1', '94', today)).toHaveProperty('error');
  });
});
