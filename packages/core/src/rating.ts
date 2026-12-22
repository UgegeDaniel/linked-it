/** The pass mark, in percent, when neither the admin nor a tutor has set one. */
export const DEFAULT_PASS_MARK = 50;

export type Rating = 'strong' | 'passing' | 'at-risk' | 'failing';

/**
 * How a score (percent right) stands against a pass mark: strong at 15 points above it (or 100%),
 * passing at the mark, at risk up to 10 points below it, failing under that. Null with no answers.
 */
export function rate(percent: number | null, passMark: number): Rating | null {
  if (percent === null) return null;
  if (percent >= Math.min(100, passMark + 15)) return 'strong';
  if (percent >= passMark) return 'passing';
  if (percent >= passMark - 10) return 'at-risk';
  return 'failing';
}
