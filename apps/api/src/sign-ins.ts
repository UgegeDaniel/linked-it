import type { Store, User } from '@linkedit/store';

type Headers = Record<string, string | string[] | undefined>;

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const KEEP_DAYS = 90;

function header(headers: Headers, name: string): string | undefined {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
}

/**
 * A short name for the device and browser, from what the browser says about itself: "iPhone, Safari",
 * "Android phone, Chrome". Chromium browsers also give the phone's model when asked (the Sec-CH-UA-Model
 * hint), which replaces "Android phone". iPhones never give their model. The raw text is never kept.
 */
export function describeDevice(userAgent: string | undefined, model?: string): string {
  const ua = userAgent ?? '';
  const device = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? /Mobile/.test(ua)
          ? 'Android phone'
          : 'Android tablet'
        : /Windows/.test(ua)
          ? 'Windows computer'
          : /Macintosh|Mac OS X/.test(ua)
            ? 'Mac'
            : /CrOS/.test(ua)
              ? 'Chromebook'
              : /Linux/.test(ua)
                ? 'Linux computer'
                : null;
  // The order matters: Edge and Samsung Internet also say "Chrome", and Chrome also says "Safari".
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /SamsungBrowser\//.test(ua)
      ? 'Samsung Internet'
      : /OPR\/|Opera/.test(ua)
        ? 'Opera'
        : /Firefox\/|FxiOS\//.test(ua)
          ? 'Firefox'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'Chrome'
            : /Safari\//.test(ua)
              ? 'Safari'
              : null;
  if (!device || !browser) return 'Unknown device';
  const named = model?.replace(/^"|"$/g, '').trim();
  return `${named || device}, ${browser}`;
}

const countries = new Intl.DisplayNames(['en'], { type: 'region' });

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** The rough city and country, from the location Vercel's network puts on each request. Never the IP address. */
export function describePlace(headers: Headers): string {
  const city = header(headers, 'x-vercel-ip-city');
  const code = header(headers, 'x-vercel-ip-country');
  let country: string | undefined;
  try {
    country = code ? countries.of(code.toUpperCase()) : undefined;
  } catch {
    country = code;
  }
  const parts = [city ? decode(city) : undefined, country].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Unknown';
}

/** When each store last dropped old sign-ins: at most once a day, since a removal rewrites the whole tab. */
const lastPrune = new WeakMap<Store, number>();

/** Notes a Google sign-in: when, on what device and roughly where. */
export function recordSignIn(store: Store, user: User, headers: Headers, now: Date) {
  user.lastSignInAt = now;
  user.lastSeenAt = now;
  store.users.save(user);
  store.signIns.insert({
    id: store.newId(),
    userId: user.id,
    at: now,
    device: describeDevice(header(headers, 'user-agent'), header(headers, 'sec-ch-ua-model')),
    place: describePlace(headers),
  });
  if (now.getTime() - (lastPrune.get(store) ?? 0) >= DAY_MS) {
    lastPrune.set(store, now.getTime());
    const cutoff = now.getTime() - KEEP_DAYS * DAY_MS;
    if (store.signIns.rows.some((s) => s.at.getTime() < cutoff)) store.signIns.remove((s) => s.at.getTime() < cutoff);
  }
}

/** Notes that the person used the app, at most once an hour, so the sheet isn't written on every call. */
export function touchLastSeen(store: Store, user: User, now: Date) {
  if (user.lastSeenAt && now.getTime() - user.lastSeenAt.getTime() < HOUR_MS) return;
  user.lastSeenAt = now;
  store.users.save(user);
}
