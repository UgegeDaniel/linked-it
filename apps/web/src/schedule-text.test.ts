import { describe, expect, it } from 'vitest';
import { countTestDays, daysText, hourLabel, testDaysAllowed, toggleDay } from './schedule-text';

describe('schedule words', () => {
  it('counts test days, empty included', () => {
    expect([countTestDays('every'), countTestDays('school'), countTestDays('mon,wed'), countTestDays('')]).toEqual([7, 5, 2, 0]);
  });

  it('writes hours the way the app does', () => {
    expect([hourLabel(0), hourLabel(7), hourLabel(12), hourLabel(19)]).toEqual(['12:00 am', '7:00 am', '12:00 pm', '7:00 pm']);
  });

  it('names a set of days', () => {
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])).toBe('every day');
    expect(daysText(['mon', 'tue', 'wed', 'thu', 'fri'])).toBe('Monday to Friday');
    expect(daysText(['mon', 'wed'])).toBe('Mon and Wed');
  });

  it('toggles a day, keeping week order', () => {
    expect(toggleDay(['wed', 'mon'], 'fri')).toEqual(['mon', 'wed', 'fri']);
    expect(toggleDay(['mon', 'wed'], 'mon')).toEqual(['wed']);
  });

  it('lets unchanged test days through a raised minimum, like the server', () => {
    expect(testDaysAllowed('mon,tue,wed', 'mon,tue,wed', 4)).toBe(true);
    expect(testDaysAllowed('mon,tue', 'mon,tue,wed', 4)).toBe(false);
    expect(testDaysAllowed('mon,tue,wed,thu', 'mon,tue,wed', 4)).toBe(true);
  });
});
