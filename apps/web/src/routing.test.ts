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
  it('lets only admins into the admin view', () => {
    expect(redirectFor(me({ onboarded: true, ageBand: 'adult', role: 'admin' }), '/admin')).toBeNull();
    expect(redirectFor(me({ onboarded: true, ageBand: 'adult', role: 'admin' }), '/admin/users/u2')).toBeNull();
    expect(redirectFor(me({ onboarded: true, ageBand: 'adult' }), '/admin')).toBe('/today');
    expect(redirectFor(me({ onboarded: true, role: 'tutor' }), '/admin/users')).toBe('/students');
  });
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

describe('redirectFor: tutors (phase 5)', () => {
  const tutor = me({ role: 'tutor', onboarded: true });
  it('keeps tutors to their screens and Settings', () => {
    expect(redirectFor(tutor, '/')).toBe('/students');
    expect(redirectFor(tutor, '/today')).toBe('/students');
    expect(redirectFor(tutor, '/my-tutor')).toBe('/students');
    expect(redirectFor(tutor, '/students')).toBeNull();
    expect(redirectFor(tutor, '/requests/r1')).toBeNull();
    expect(redirectFor(tutor, '/settings/appearance')).toBeNull();
  });
  it('lets the admin reach the tutor screens as the default tutor, and no one else', () => {
    expect(redirectFor(me({ role: 'admin', onboarded: true, ageBand: 'adult' }), '/students')).toBeNull();
    expect(redirectFor(me({ onboarded: true, ageBand: 'adult' }), '/students')).toBe('/today');
    expect(redirectFor(me({ onboarded: true, ageBand: 'student', student: { stage: 'open' } }), '/requests')).toBe('/today');
  });
  it('gives students their tutor screens, and not adults', () => {
    expect(redirectFor(me({ onboarded: true, ageBand: 'student', student: { stage: 'open' } }), '/my-tutor/add')).toBeNull();
    expect(redirectFor(me({ onboarded: true, ageBand: 'adult' }), '/my-tutor')).toBe('/today');
  });
  it("opens a parent's change link for anyone", () => {
    expect(redirectFor(null, '/parent/abc.def')).toBeNull();
    expect(redirectFor(me(), '/onboarding/tutor')).toBeNull();
  });
  it('opens the full report and stop links for anyone', () => {
    for (const path of ['/report/abc.def', '/stop/abc.def']) {
      expect(redirectFor(null, path)).toBeNull();
      expect(redirectFor(me(), path)).toBeNull();
      expect(redirectFor(me({ onboarded: true, ageBand: 'adult' }), path)).toBeNull();
    }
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
