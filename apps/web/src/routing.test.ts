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
  dateOfBirth: null,
  student: null,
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
  it('walks students through their sign-up and holds them at the waiting screen', () => {
    const signingUp = me({ ageBand: 'student', student: { stage: 'details' } });
    expect(redirectFor(signingUp, '/onboarding/exams')).toBeNull();
    expect(redirectFor(signingUp, '/onboarding/parent')).toBeNull();
    expect(redirectFor(signingUp, '/onboarding/setup')).toBe('/onboarding/about');
    expect(redirectFor(signingUp, '/onboarding/waiting')).toBe('/onboarding/exams');
    expect(redirectFor(me({ ageBand: 'adult' }), '/onboarding/exams')).toBe('/onboarding/about');
    const waiting = me({ ageBand: 'student', student: { stage: 'waiting' } });
    expect(redirectFor(waiting, '/onboarding/exams')).toBe('/onboarding/waiting');
    expect(redirectFor(waiting, '/today')).toBe('/onboarding/waiting');
    expect(redirectFor(waiting, '/onboarding/waiting')).toBeNull();
  });
  it('keeps approved students off the adults’ screens', () => {
    const student = me({ ageBand: 'student', onboarded: true, student: { stage: 'open' } });
    expect(redirectFor(student, '/progress')).toBe('/today');
    expect(redirectFor(student, '/quiz/abc')).toBe('/today');
    expect(redirectFor(student, '/settings')).toBeNull();
    expect(redirectFor(student, '/test/abc')).toBeNull();
    expect(redirectFor(student, '/history')).toBeNull();
    expect(redirectFor(student, '/extra')).toBeNull();
  });

  it('keeps adults off the students’ test screens', () => {
    const adult = me({ ageBand: 'adult', onboarded: true });
    expect(redirectFor(adult, '/test/abc')).toBe('/today');
    expect(redirectFor(adult, '/history')).toBe('/today');
    expect(redirectFor(adult, '/quiz/abc')).toBeNull();
  });
  it('opens a parent’s approval link for anyone', () => {
    expect(redirectFor(null, '/consent/abc.def')).toBeNull();
    expect(redirectFor(me({ ageBand: 'adult', onboarded: true }), '/consent/abc.def')).toBeNull();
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
