import { describe, expect, it } from 'vitest';
import { checkTestDays, describeTestDays, DEFAULT_MIN_TEST_DAYS, DEFAULT_SCHEDULE, parseTestDays, testWeekdays, weekdayOf } from './schedule.js';
import { isTestDay } from './tutor.js';

describe('test days', () => {
  it('reads chosen weekdays', () => {
    // 2026-12-14 is a Monday.
    expect(isTestDay('2026-12-14', 'mon,wed,fri,sat')).toBe(true);
    expect(isTestDay('2026-12-15', 'mon,wed,fri,sat')).toBe(false);
    expect(isTestDay('2026-12-19', 'mon,wed,fri,sat')).toBe(true);
    expect(isTestDay('2026-12-20', 'school')).toBe(false);
    expect(isTestDay('2026-12-20', 'every')).toBe(true);
  });

  it('counts the presets', () => {
    expect(testWeekdays('every')).toHaveLength(7);
    expect(testWeekdays('school')).toEqual(['mon', 'tue', 'wed', 'thu', 'fri']);
  });

  it('reads anything unknown as every day', () => {
    expect(parseTestDays('nonsense')).toBe('every');
    expect(parseTestDays('')).toBe('every');
    expect(parseTestDays('mon,funday')).toBe('every');
    expect(parseTestDays('school')).toBe('school');
    expect(parseTestDays(' Fri, mon ')).toBe('mon,fri');
  });

  it('puts chosen days in week order and refuses too few', () => {
    expect(checkTestDays('sun,mon,tue,wed', 4)).toBe('mon,tue,wed,sun');
    expect(checkTestDays('mon,tue,wed,thu,fri,sat,sun', 4)).toBe('every');
    expect(checkTestDays('mon,tue,wed,thu,fri', 4)).toBe('school');
    expect(checkTestDays('mon,tue', 4)).toBeNull();
    expect(checkTestDays('mon,mon,tue,wed', 4)).toBeNull();
    expect(checkTestDays('school', 6)).toBeNull();
    expect(checkTestDays('every', 7)).toBe('every');
    expect(checkTestDays('bogus', 1)).toBeNull();
    expect(DEFAULT_MIN_TEST_DAYS).toBe(4);
  });
});

describe('test days in words', () => {
  it('names presets and lists', () => {
    expect(describeTestDays('every')).toBe('every day');
    expect(describeTestDays('school')).toBe('school days');
    expect(describeTestDays('mon,wed,fri,sat')).toBe('Mon, Wed, Fri and Sat');
  });
});

describe('email schedule', () => {
  it('has the defaults from the spec', () => {
    expect(DEFAULT_SCHEDULE).toEqual({
      morning: { hour: 7, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
      evening: { hour: 19, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
      report: { hour: 9, day: 'sat' },
    });
  });

  it('names the weekday of a date', () => {
    expect(weekdayOf('2026-12-14')).toBe('mon');
    expect(weekdayOf('2026-12-20')).toBe('sun');
  });
});
