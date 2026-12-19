/** Smart repeat gaps in days, after a wrong answer: 3, then 7, then 14. */
export const REPEAT_GAPS_DAYS = [3, 7, 14] as const;

export interface AnswerRecord {
  questionId: string;
  correct: boolean;
  answeredAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When a question is next due, worked out from its answer log (the source of truth).
 * Returns null when the question has no wrong answer outstanding, or has been
 * answered right at every repeat step (mastered).
 */
export function nextDueDate(log: readonly AnswerRecord[]): Date | null {
  const sorted = [...log].sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());
  const lastWrongIdx = sorted.map((a) => a.correct).lastIndexOf(false);
  if (lastWrongIdx === -1) return null;

  const since = sorted.slice(lastWrongIdx + 1);
  const step = since.filter((a) => a.correct).length;
  if (step >= REPEAT_GAPS_DAYS.length) return null;

  const from = since.length > 0 ? since[since.length - 1]!.answeredAt : sorted[lastWrongIdx]!.answeredAt;
  return new Date(from.getTime() + REPEAT_GAPS_DAYS[step]! * DAY_MS);
}

export function isMastered(log: readonly AnswerRecord[]): boolean {
  if (log.length === 0) return false;
  const sorted = [...log].sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());
  const lastWrongIdx = sorted.map((a) => a.correct).lastIndexOf(false);
  if (lastWrongIdx === -1) return true;
  return sorted.slice(lastWrongIdx + 1).filter((a) => a.correct).length >= REPEAT_GAPS_DAYS.length;
}
