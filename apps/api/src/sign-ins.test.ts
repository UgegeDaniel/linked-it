import { MemorySheetClient, Store, type User } from '@linkedit/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { describeDevice, describePlace, recordSignIn, touchLastSeen } from './sign-ins.js';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
  samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
};

describe('describeDevice', () => {
  it.each([
    [UA.iphone, undefined, 'iPhone, Safari'],
    [UA.ipad, undefined, 'iPad, Safari'],
    [UA.androidChrome, undefined, 'Android phone, Chrome'],
    [UA.androidChrome, '"Infinix X6833B"', 'Infinix X6833B, Chrome'],
    [UA.androidChrome, '""', 'Android phone, Chrome'],
    [UA.androidFirefox, undefined, 'Android phone, Firefox'],
    [UA.samsung, undefined, 'Android phone, Samsung Internet'],
    [UA.windowsEdge, undefined, 'Windows computer, Edge'],
    [UA.macChrome, undefined, 'Mac, Chrome'],
    [undefined, undefined, 'Unknown device'],
    ['curl/8.4.0', undefined, 'Unknown device'],
  ])('names %s as %s', (ua, model, expected) => {
    expect(describeDevice(ua, model)).toBe(expected);
  });
});

describe('describePlace', () => {
  it('gives the city and country from the network', () => {
    expect(describePlace({ 'x-vercel-ip-city': 'Lagos', 'x-vercel-ip-country': 'NG' })).toBe('Lagos, Nigeria');
  });
  it('decodes a city name', () => {
    expect(describePlace({ 'x-vercel-ip-city': 'S%C3%A3o%20Paulo', 'x-vercel-ip-country': 'BR' })).toBe('São Paulo, Brazil');
  });
  it('gives the country alone when the city is missing', () => {
    expect(describePlace({ 'x-vercel-ip-country': 'NG' })).toBe('Nigeria');
  });
  it('says Unknown when the network gives nothing', () => {
    expect(describePlace({})).toBe('Unknown');
  });
  it('keeps a badly encoded city as it came', () => {
    expect(describePlace({ 'x-vercel-ip-city': 'Ab%ZZ', 'x-vercel-ip-country': 'NG' })).toBe('Ab%ZZ, Nigeria');
  });
});

describe('sign-in records', () => {
  let store: Store;
  const user = (): User => ({
    id: 'u1',
    googleId: 'g1',
    email: 'a@example.test',
    name: 'A',
    pictureUrl: null,
    role: 'learner',
    ageBand: 'adult',
    onboardedAt: null,
    dateOfBirth: null,
    sessionEpoch: 0,
    lastSignInAt: null,
    lastSeenAt: null,
    createdAt: new Date('2026-12-01T00:00:00Z'),
  });

  beforeEach(async () => {
    store = new Store(new MemorySheetClient({ Repo: [['Question']] }), { minWriteGapMs: 0 });
    await store.open();
  });

  it('records the sign-in with its device and place, and marks the user', () => {
    const u = user();
    store.users.insert(u);
    const now = new Date('2026-12-21T10:00:00Z');
    recordSignIn(store, u, { 'user-agent': UA.iphone, 'x-vercel-ip-city': 'Lagos', 'x-vercel-ip-country': 'NG' }, now);
    expect(store.signIns.rows).toEqual([{ id: expect.any(String), userId: 'u1', at: now, device: 'iPhone, Safari', place: 'Lagos, Nigeria' }]);
    expect(u).toMatchObject({ lastSignInAt: now, lastSeenAt: now });
  });

  it('removes sign-ins older than 90 days', () => {
    const u = user();
    store.users.insert(u);
    const now = new Date('2026-12-21T10:00:00Z');
    const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
    store.signIns.insert({ id: 'old', userId: 'u1', at: daysAgo(91), device: 'x', place: 'x' });
    store.signIns.insert({ id: 'kept', userId: 'u1', at: daysAgo(89), device: 'x', place: 'x' });
    recordSignIn(store, u, {}, now);
    expect(store.signIns.rows.map((s) => s.id)).toContain('kept');
    expect(store.signIns.rows.map((s) => s.id)).not.toContain('old');
  });

  it('touches last seen at most once an hour', () => {
    const u = { ...user(), lastSeenAt: new Date('2026-12-21T09:01:00Z') };
    store.users.insert(u);
    touchLastSeen(store, u, new Date('2026-12-21T10:00:00Z'));
    expect(u.lastSeenAt).toEqual(new Date('2026-12-21T09:01:00Z'));
    touchLastSeen(store, u, new Date('2026-12-21T10:02:00Z'));
    expect(u.lastSeenAt).toEqual(new Date('2026-12-21T10:02:00Z'));
  });
});
