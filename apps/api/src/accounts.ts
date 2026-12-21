import type { Store } from '@linkedit/store';

/** Removes an account and everything it owns from the sheet. */
export function deleteAccount(store: Store, userId: string) {
  store.answers.remove((a) => a.userId === userId);
  store.projects.remove((p) => p.userId === userId);
  store.quizzes.remove((q) => q.userId === userId);
  store.settings.remove((s) => s.userId === userId);
  store.students.remove((s) => s.userId === userId);
  store.users.remove((u) => u.id === userId);
}
