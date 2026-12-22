import type { Rating } from '@linkedit/core';

// Words and pill colours for a student's rating against their pass mark, shared by the student, tutor and admin pages.

export const RATING_LABEL: Record<Rating, string> = { strong: 'Strong', passing: 'Passing', 'at-risk': 'At risk', failing: 'Failing' };

/** The rating's name, or "No tests yet" when there is nothing to rate. */
export function ratingText(rating: Rating | null): string {
  return rating ? RATING_LABEL[rating] : 'No tests yet';
}

export function ratingClass(rating: Rating | null): string {
  return rating ? `pill rating-${rating}` : 'pill soft';
}
