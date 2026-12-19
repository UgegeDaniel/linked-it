/** under13: cannot sign up. student: 13 to 20, exam practice. adult: 21 and over, skills and projects. */
export type AgeBand = 'under13' | 'student' | 'adult';

export const STUDENT_MIN_AGE = 13;
export const ADULT_MIN_AGE = 21;
export const CONSENT_AGE = 18;

/** Whole years between dateOfBirth and today (UTC). */
export function ageOn(dateOfBirth: Date, today: Date): number {
  let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (today.getUTCMonth() === dateOfBirth.getUTCMonth() && today.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function ageBand(dateOfBirth: Date, today: Date): AgeBand {
  if (dateOfBirth.getTime() > today.getTime()) throw new RangeError('Date of birth is in the future');
  const age = ageOn(dateOfBirth, today);
  if (age < STUDENT_MIN_AGE) return 'under13';
  if (age < ADULT_MIN_AGE) return 'student';
  return 'adult';
}

/** Under 18s need a parent or guardian to approve their account by email. */
export function needsParentApproval(dateOfBirth: Date, today: Date): boolean {
  return ageOn(dateOfBirth, today) < CONSENT_AGE;
}
