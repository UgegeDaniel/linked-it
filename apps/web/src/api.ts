export interface Me {
  id: string;
  email: string;
  name: string;
  pictureUrl: string | null;
  role: 'learner' | 'admin';
  ageBand: 'under13' | 'teen' | 'student' | 'adult' | null;
  onboarded: boolean;
}

export interface Subject {
  id: string;
  name: string;
  shortName: string;
  blurb: string;
}

export interface QuizSummary {
  id: string;
  kind: 'daily' | 'practice';
  status: 'ready' | 'in_progress' | 'done';
  total: number;
  durationSeconds: number;
  percent: number | null;
  split: { subjectId: string; shortName: string; count: number }[];
  notes: { subjectId: string; subjectName: string; topicName: string; notes: string }[];
}

export interface TopicScore {
  topicId: string;
  topicName: string;
  percent: number;
  answered: number;
}

export interface Today {
  quiz: QuizSummary | null;
  streak: number;
  focus: TopicScore[];
}

export interface StartedQuiz {
  id: string;
  startedAt: string;
  durationSeconds: number;
  serverNow: string;
  questions: {
    position: number;
    chosenKey: string | null;
    subjectName: string;
    topicName: string;
    prompt: string;
    options: { key: string; text: string }[];
  }[];
}

export interface Results {
  id: string;
  kind: 'daily' | 'practice';
  correct: number;
  total: number;
  percent: number;
  secondsTaken: number;
  durationSeconds: number;
  bySubject: { subjectId: string; shortName: string; correct: number; total: number }[];
  review: {
    position: number;
    shortName: string;
    prompt: string;
    correct: boolean;
    chosenKey: string | null;
    chosenText: string | null;
    answerKey: string;
    answerText: string;
    explanation: string;
  }[];
}

export interface Progress {
  streak: number;
  accuracy: number | null;
  quizzesDone: number;
  projectsHandedIn: number;
  subjects: { id: string; shortName: string }[];
  trend: { date: string; percent: number; bySubject: Record<string, number> }[];
  focus: TopicScore[];
}

export interface Settings {
  questionsPerDay: number;
  morningReminder: boolean;
  eveningNudge: boolean;
  timeZone: string;
  subjects: { id: string; name: string; shortName: string }[];
}

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Lagos';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

async function call<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: 'include',
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'request_failed');
  return data as T;
}

export async function getMe(): Promise<Me | null> {
  try {
    return await call<Me>('GET', '/api/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export const api = {
  checkAge: (dateOfBirth: string) =>
    call<{ route: 'adult' | 'student' }>('POST', '/api/onboarding/age', { dateOfBirth, timeZone: localTimeZone() }),
  joinStudentWaitlist: () => call<{ ok: true }>('POST', '/api/onboarding/student-waitlist', {}),
  subjects: () => call<Subject[]>('GET', '/api/subjects'),
  setup: (body: { subjectIds: string[]; questionsPerDay: number; morningReminder: boolean; eveningNudge: boolean; timeZone: string }) =>
    call<{ ok: true }>('POST', '/api/onboarding/setup', body),
  today: () => call<Today>('GET', '/api/today'),
  quiz: (id: string) => call<QuizSummary>('GET', `/api/quizzes/${id}`),
  start: (id: string) => call<StartedQuiz>('POST', `/api/quizzes/${id}/start`, {}),
  answer: (id: string, position: number, key: string) => call<{ ok: true }>('PUT', `/api/quizzes/${id}/answers/${position}`, { key }),
  submit: (id: string, answers: { position: number; key: string }[], keepalive = false) =>
    call<{ ok: true }>('POST', `/api/quizzes/${id}/submit`, { answers }, { keepalive }),
  results: (id: string) => call<Results>('GET', `/api/quizzes/${id}/results`),
  practice: (id: string) => call<QuizSummary>('POST', `/api/quizzes/${id}/practice`, {}),
  progress: () => call<Progress>('GET', '/api/progress'),
  settings: () => call<Settings>('GET', '/api/settings'),
  updateSettings: (body: Partial<{ subjectIds: string[]; questionsPerDay: number; morningReminder: boolean; eveningNudge: boolean }>) =>
    call<{ ok: true }>('PATCH', '/api/settings', body),
  deleteAccount: () => call<{ ok: true }>('DELETE', '/api/me'),
  logout: () => fetch('/auth/logout', { method: 'POST', credentials: 'include' }),
};
