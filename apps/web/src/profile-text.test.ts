import { describe, expect, it } from 'vitest';
import { missingText, promptText } from './profile-text';

describe('profile words', () => {
  it('asks for the class or region, or for the exact exam in place of a retired one', () => {
    expect(promptText('class')).toBe('Add your class so we can show the exams you can sit.');
    expect(promptText('region')).toBe('Add your class so we can show the exams you can sit.');
    expect(promptText('exam')).toBe('Choose your exact exam: GCSE and A Level now go by board, and Canadian exams by province.');
  });

  it('names the required subjects a student doesn’t take, and the exams that need them', () => {
    expect(missingText(['waec', 'jamb'], ['english-language'])).toBe('WAEC and JAMB need English Language in your subjects. Ask your tutor to add it.');
    expect(missingText(['sat'], ['english-language', 'mathematics'])).toBe(
      'SAT needs English Language and Mathematics in your subjects. Ask your tutor to add them.',
    );
    expect(missingText(['waec'], [])).toBe('');
  });
});
