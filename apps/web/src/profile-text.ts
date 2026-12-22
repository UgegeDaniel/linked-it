import { EXAMS_LIST, examShortName, examSubject } from '@linkedit/core';

// Words for a student's profile: the Today prompt, and the note about required subjects in Settings.

/** The Today card for a student who must still add their class or region, or choose an exact exam. */
export function promptText(update: 'class' | 'region' | 'exam'): string {
  return update === 'exam'
    ? 'Choose your exact exam: GCSE and A Level now go by board, and Canadian exams by province.'
    : 'Add your class so we can show the exams you can sit.';
}

const and = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

/** "WAEC and JAMB need English Language in your subjects. Ask your tutor to add it." Empty when nothing is missing. */
export function missingText(examIds: string[], missing: string[]): string {
  if (!missing.length) return '';
  const needing = examIds.filter((id) => EXAMS_LIST.find((e) => e.id === id)?.required.some((r) => missing.includes(r)));
  const names = missing.map((id) => examSubject(id)?.name ?? id);
  return `${and(needing.map(examShortName))} ${needing.length > 1 ? 'need' : 'needs'} ${and(names)} in your subjects. Ask your tutor to add ${missing.length > 1 ? 'them' : 'it'}.`;
}
