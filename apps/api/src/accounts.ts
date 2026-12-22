import type { Store } from '@linkedit/store';

/** Removes an account and everything it owns from the sheet. */
export function deleteAccount(store: Store, userId: string) {
  store.answers.remove((a) => a.userId === userId);
  store.projects.remove((p) => p.userId === userId);
  store.quizzes.remove((q) => q.userId === userId);
  store.settings.remove((s) => s.userId === userId);
  store.students.remove((s) => s.userId === userId);
  store.requests.remove((r) => r.studentId === userId);
  store.signIns.remove((s) => s.userId === userId);
  store.sends.remove((s) => s.userId === userId);
  store.testChanges.remove((t) => t.studentId === userId);
  store.emailTimes.remove((t) => t.userId === userId);
  store.passMarks.remove((m) => m.studentId === userId);
  // A tutor's students go back to the default tutor; their requests stay, for whoever tutors them next.
  if (store.tutors.rows.some((t) => t.userId === userId)) {
    for (const s of store.students.rows.filter((x) => x.tutorId === userId)) {
      s.tutorId = null;
      store.students.save(s);
    }
    store.tutors.remove((t) => t.userId === userId);
  }
  store.users.remove((u) => u.id === userId);
}
