// Pictures from the design: a faint background behind each screen (a doodle for a subject, or a faded photo),
// the adult tracks' icons, and the subject pictures in the extra-test picker. The files are in public/img.
import { useLayoutEffect, useSyncExternalStore, type CSSProperties } from 'react';

export type Art = { kind: 'doodle'; src: string } | { kind: 'photo'; src: string; position: string };

const doodle = (name: string): Art => ({ kind: 'doodle', src: `/img/doodles/${name}.svg` });
const photo = (name: string, position: string): Art => ({ kind: 'photo', src: `/img/${name}.jpg`, position });

// Subject names come from the question sheet, so they are matched loosely. Order matters: "Further
// Mathematics" before "Mathematics", and "Literature in English" before "English".
const DOODLES: [RegExp, string][] = [
  [/further math/i, 'further-mathematics'],
  [/math/i, 'mathematics'],
  [/literature/i, 'literature'],
  [/english/i, 'english-language'],
  [/physics/i, 'physics'],
  [/chemistry/i, 'chemistry'],
  [/biology/i, 'biology'],
  [/agric/i, 'agricultural-science'],
  [/geography/i, 'geography'],
  [/economics/i, 'economics'],
  [/government/i, 'government'],
  [/civic/i, 'civic-education'],
  [/data/i, 'data'],
  [/web/i, 'web'],
  [/credit/i, 'credit-risk'],
];

/** The doodle background for a subject, or null when the design has none for it. */
export function doodleFor(subject: string): Art | null {
  const hit = DOODLES.find(([re]) => re.test(subject));
  return hit ? doodle(hit[1]) : null;
}

/**
 * Each screen's background, as the design gives it. Test and quiz screens start from these and switch to the
 * subject of the question on screen (see SubjectBackdrop).
 */
export function artFor(path: string, student: boolean): Art | null {
  const is = (re: RegExp) => re.test(path);
  if (path === '/' || path === '/today') return student ? doodle('mathematics') : doodle('data');
  if (is(/^\/too-young$/)) return photo('library', '70% 30%');
  if (is(/^\/consent\//)) return photo('library', '70% 40%');
  if (is(/^\/parent\//)) return doodle('geography');
  if (is(/^\/onboarding\/(about|student|exams)$/)) return photo('graduation', '50% 40%');
  if (is(/^\/onboarding\/subjects$/)) return doodle('english-language');
  if (is(/^\/onboarding\/parent$/)) return photo('library', '70% 40%');
  if (is(/^\/onboarding\/waiting$/)) return photo('student-books', '60% 25%');
  if (is(/^\/onboarding\/setup$/)) return doodle('web');
  if (is(/^\/onboarding\/tutor$/)) return doodle('literature');
  if (is(/^\/(test|quiz)\/[^/]+\/(results|review)$/)) return photo('graduation', '50% 50%');
  if (is(/^\/test\/[^/]+$/)) return doodle('mathematics');
  if (is(/^\/quiz\/[^/]+(\/notes)?$/)) return doodle('data');
  if (is(/^\/history$/)) return doodle('biology');
  if (is(/^\/extra$/)) return doodle('economics');
  if (is(/^\/my-tutor\/add$/)) return doodle('chemistry');
  if (is(/^\/my-tutor$/)) return doodle('physics');
  if (is(/^\/students$/)) return photo('library', '70% 40%');
  if (is(/^\/(requests|students)\//) || path === '/requests') return doodle('further-mathematics');
  if (is(/^\/project\/hand-in$/)) return doodle('web');
  if (is(/^\/project\/[^/]+\/share$/)) return photo('student-books', '60% 30%');
  if (path === '/project') return doodle('data');
  if (path === '/progress') return photo('charts', '50% 50%');
  if (path === '/settings/appearance') return doodle('web');
  if (path === '/settings') return doodle('credit-risk');
  if (path === '/admin' || path.startsWith('/admin/')) return doodle('data');
  return null;
}

// The subject on screen, set by the test and quiz screens, wins over the screen's own background. 'none' is a
// subject without a doodle: it shows nothing rather than the screen's default subject, which would mislead.
let subjectArt: Art | 'none' | null = null;
const listeners = new Set<() => void>();
function setSubjectArt(art: Art | 'none' | null) {
  subjectArt = art;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** Put this on a screen to show the doodle for the subject of what's on screen. */
export function SubjectBackdrop({ subject }: { subject: string }) {
  // Layout effects, so the next screen never paints with the last question's subject.
  useLayoutEffect(() => {
    setSubjectArt(doodleFor(subject) ?? 'none');
    return () => setSubjectArt(null);
  }, [subject]);
  return null;
}

/** The faint layer behind every screen. Doodles take the theme's text colour, so they suit light and dark. */
export function Backdrop({ art }: { art: Art | null }) {
  const override = useSyncExternalStore(subscribe, () => subjectArt);
  const shown = override === 'none' ? null : (override ?? art);
  if (!shown) return null;
  const style = { '--art': `url("${shown.src}")` } as CSSProperties;
  if (shown.kind === 'photo') style.backgroundPosition = shown.position;
  return <div className={`backdrop ${shown.kind}`} style={style} aria-hidden="true" />;
}

function trackOf(subject: string): 'data' | 'web' | 'credit' | null {
  return /credit/i.test(subject) ? 'credit' : /web/i.test(subject) ? 'web' : /data/i.test(subject) ? 'data' : null;
}

/** Whether a subject is one of the adult tracks, which have their own icons. */
export const isTrack = (subject: string) => trackOf(subject) !== null;

/** The adult tracks' icons from the design, coloured by the theme. Null for any other subject. */
export function TrackIcon({ subject, size }: { subject: string; size: number }) {
  const which = trackOf(subject);
  if (!which) return null;
  const box = { width: size, height: size, borderRadius: Math.round(size * 0.27) };
  return (
    <span className={`track-icon ${which}`} style={box} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 44 44">
        {which === 'data' && (
          <>
            <rect x="9" y="26" width="6" height="10" rx="1.5" fill="var(--ring-b)" />
            <rect x="18" y="20" width="6" height="16" rx="1.5" fill="var(--ring-b)" />
            <rect x="27" y="14" width="6" height="22" rx="1.5" fill="var(--primary)" />
            <path d="M8 21 L18 15 L26 18 L36 8" fill="none" stroke="var(--ring-a)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="36" cy="8" r="2.4" fill="var(--ring-a)" />
          </>
        )}
        {which === 'web' && (
          <>
            <rect x="7" y="9" width="30" height="26" rx="4" fill="var(--surface)" stroke="var(--warn-ink)" strokeWidth="2" />
            <path d="M7 15 H37" stroke="var(--warn-ink)" strokeWidth="2" />
            <circle cx="11" cy="12" r="1.1" fill="var(--ring-a)" />
            <circle cx="14.5" cy="12" r="1.1" fill="var(--ring-a)" />
            <path
              d="M17 21 L13.5 25 L17 29 M27 21 L30.5 25 L27 29 M24 20 L20 30"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        )}
        {which === 'credit' && (
          <>
            <path d="M9 30 A13 13 0 0 1 35 30" fill="none" stroke="var(--border)" strokeWidth="5" strokeLinecap="round" />
            <path d="M9 30 A13 13 0 0 1 16 18.5" fill="none" stroke="var(--ring-b)" strokeWidth="5" strokeLinecap="round" />
            <path d="M22 17 A13 13 0 0 1 30 20" fill="none" stroke="var(--gold)" strokeWidth="5" strokeLinecap="round" />
            <path d="M33 24 A13 13 0 0 1 35 30" fill="none" stroke="var(--ring-a)" strokeWidth="5" strokeLinecap="round" />
            <path d="M22 30 L29 22" stroke="var(--text)" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="22" cy="30" r="2.6" fill="var(--text)" />
          </>
        )}
      </svg>
    </span>
  );
}

const PICTURES: [RegExp, string][] = [
  [/english language|^english$/i, '/img/english.jpg'],
  [/^(mathematics|maths|physics|chemistry)$/i, '/img/blackboard.jpg'],
];

/** The small picture beside a subject in the extra-test picker: a photo where the design has one, else its initial. */
export function SubjectPicture({ subject }: { subject: string }) {
  const src = PICTURES.find(([re]) => re.test(subject))?.[1];
  if (src) return <img className="subject-pic" src={src} alt="" />;
  return (
    <span className="subject-pic initial" aria-hidden="true">
      {subject.charAt(0)}
    </span>
  );
}
