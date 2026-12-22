import { describe, expect, it } from 'vitest';
import { filterUsers, PEOPLE_FILTERS } from './admin-filters';
import type { AdminUserRow } from './api';

const row = (name: string, extra: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: name,
  name,
  email: `${name.toLowerCase()}@example.test`,
  type: 'adult',
  createdAt: '2026-12-01T08:00:00.000Z',
  lastSignInAt: null,
  lastSeenAt: null,
  lastDevice: null,
  lastPlace: null,
  groups: [],
  testsTaken: 0,
  rating: null,
  ...extra,
});

const rows = [
  row('Ada', { type: 'tutor' }),
  row('Bola', { type: 'student', groups: ['new', 'active-today', 'active-7d'], lastSeenAt: '2026-12-17T08:00:00.000Z' }),
  row('Chi', { groups: ['active-7d'], lastSeenAt: '2026-12-16T08:00:00.000Z' }),
  row('Dayo', { type: 'not set up' }),
];
const names = (list: AdminUserRow[]) => list.map((u) => u.name);

describe('admin people filters', () => {
  it('keeps the people the card counted', () => {
    expect(names(filterUsers(rows, 'tutor', ''))).toEqual(['Ada']);
    expect(names(filterUsers(rows, 'not-set-up', ''))).toEqual(['Dayo']);
    expect(names(filterUsers(rows, 'new', ''))).toEqual(['Bola']);
    expect(names(filterUsers(rows, 'active-today', ''))).toEqual(['Bola']);
  });

  it('lists the active ones most recently active first', () => {
    expect(names(filterUsers([rows[2]!, rows[1]!], 'active-7d', ''))).toEqual(['Bola', 'Chi']);
  });

  it('searches within the filter, and with no filter, everyone', () => {
    expect(names(filterUsers(rows, 'active-7d', 'chi'))).toEqual(['Chi']);
    expect(names(filterUsers(rows, null, 'example'))).toEqual(['Ada', 'Bola', 'Chi', 'Dayo']);
  });

  it('has a label for every filter, and nothing for an unknown one', () => {
    expect(PEOPLE_FILTERS.tutor.label).toBe('Tutors');
    expect(PEOPLE_FILTERS['active-today'].label).toBe('Active today');
    expect(names(filterUsers(rows, 'nonsense', ''))).toEqual(['Ada', 'Bola', 'Chi', 'Dayo']);
  });
});
