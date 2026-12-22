import type { AdminUserRow } from './api';

type Filter = { label: string; test: (u: AdminUserRow) => boolean; byActivity?: boolean };

/** What each admin overview card opens: the same people it counted. */
export const PEOPLE_FILTERS = {
  adult: { label: 'Adults', test: (u) => u.type === 'adult' },
  student: { label: 'Students', test: (u) => u.type === 'student' },
  tutor: { label: 'Tutors', test: (u) => u.type === 'tutor' },
  admin: { label: 'Admins', test: (u) => u.type === 'admin' },
  'not-set-up': { label: 'Not set up', test: (u) => u.type === 'not set up' },
  new: { label: 'Signed up, last 7 days', test: (u) => u.groups.includes('new') },
  'active-today': { label: 'Active today', test: (u) => u.groups.includes('active-today'), byActivity: true },
  'active-7d': { label: 'Active, last 7 days', test: (u) => u.groups.includes('active-7d'), byActivity: true },
} satisfies Record<string, Filter>;

export type PeopleFilter = keyof typeof PEOPLE_FILTERS;

export function isPeopleFilter(id: string | null): id is PeopleFilter {
  return id !== null && Object.hasOwn(PEOPLE_FILTERS, id);
}

/** The people a card counted, then the search on top. Active lists put the most recently active first. */
export function filterUsers(rows: AdminUserRow[], filter: string | null, query: string): AdminUserRow[] {
  const q = query.trim().toLowerCase();
  const f: Filter | null = isPeopleFilter(filter) ? PEOPLE_FILTERS[filter] : null;
  const kept = rows.filter((u) => (!f || f.test(u)) && (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)));
  return f?.byActivity ? [...kept].sort((a, b) => (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '')) : kept;
}
