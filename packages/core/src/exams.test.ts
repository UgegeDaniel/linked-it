import { describe, expect, it } from 'vitest';
import { checkStudentChoice, COUNTRIES, countrySubjects, describeSplit, EXAM_SUBJECTS, examsRequiring, requiredSubjects } from './exams.js';

describe('student exams and subjects', () => {
  it('offers the UK, US and Canada with their own exams and subjects', () => {
    const exams = (name: string) => COUNTRIES.find((c) => c.name === name)!.exams.map((e) => e.id);
    expect(exams('United Kingdom')).toEqual(['gcse', 'alevel']);
    expect(exams('United States')).toEqual(['sat', 'act', 'ap']);
    expect(exams('Canada')).toEqual(['provincial', 'sat', 'ap']);
    const uk = countrySubjects('United Kingdom').map((s) => s.id);
    expect(uk).toContain('history');
    expect(uk).not.toContain('civic-education');
    expect(countrySubjects('Nigeria').map((s) => s.id)).not.toContain('history');
    expect(examsRequiring(['gcse', 'alevel'])).toEqual(['gcse']);
    expect(checkStudentChoice('United States', ['sat'], ['english-language', 'mathematics', 'psychology'])).toBeNull();
    expect(checkStudentChoice('United States', ['ap'], ['agricultural-science'])).toBe('unknown_subject');
    expect(checkStudentChoice('United Kingdom', ['gcse'], ['history'])).toBe('missing_required');
  });

  it('lists each country’s exams as in the design', () => {
    expect(COUNTRIES.map((c) => c.name)).toEqual(['Nigeria', 'Ghana', 'Sierra Leone', 'The Gambia', 'Liberia', 'United Kingdom', 'United States', 'Canada']);
    expect(COUNTRIES[0]!.exams.map((e) => e.id)).toEqual(['waec', 'neco', 'jamb', 'bece']);
    expect(COUNTRIES[3]!.exams.map((e) => e.id)).toEqual(['waec', 'gabece']);
  });

  it('gives subjects stable ids', () => {
    expect(EXAM_SUBJECTS.slice(0, 2).map((s) => s.id)).toEqual(['english-language', 'mathematics']);
    expect(new Set(EXAM_SUBJECTS.map((s) => s.id)).size).toBe(EXAM_SUBJECTS.length);
  });

  it('describes how 60 questions split across subjects', () => {
    expect(describeSplit(5)).toBe('5 subjects: 12 questions each');
    expect(describeSplit(7)).toBe('7 subjects: 4 with 9 questions, 3 with 8');
    expect(describeSplit(1)).toBe('1 subject: 60 questions each');
  });

  it('makes English and Maths compulsory for WAEC only', () => {
    expect(requiredSubjects(['waec', 'jamb'])).toEqual(['english-language', 'mathematics']);
    expect(requiredSubjects(['jamb'])).toEqual([]);
  });

  it('checks a choice of country, exams and subjects', () => {
    const core = ['english-language', 'mathematics', 'physics'];
    expect(checkStudentChoice('Nigeria', ['waec', 'jamb'], core)).toBeNull();
    expect(checkStudentChoice('Narnia', ['waec'], core)).toBe('unknown_country');
    expect(checkStudentChoice('Nigeria', [], core)).toBe('no_exams');
    expect(checkStudentChoice('Liberia', ['jamb'], core)).toBe('unknown_exam');
    expect(checkStudentChoice('Nigeria', ['jamb'], [])).toBe('no_subjects');
    expect(checkStudentChoice('Nigeria', ['jamb'], ['astrology'])).toBe('unknown_subject');
    expect(
      checkStudentChoice(
        'Nigeria',
        ['jamb'],
        EXAM_SUBJECTS.slice(0, 10).map((s) => s.id),
      ),
    ).toBe('too_many_subjects');
    expect(checkStudentChoice('Ghana', ['waec'], ['physics', 'mathematics'])).toBe('missing_required');
  });
});
