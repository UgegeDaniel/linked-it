import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from './router';

// Theme colours, so subjects follow the learner's theme.
const SUBJECT_COLOURS = ['var(--ring-b)', 'var(--ring-a)', 'var(--subject-3)', 'var(--primary)', 'var(--warn-ink)'];

/** A steady colour per subject, by its place in the learner's list. */
export function subjectColour(index: number): string {
  return SUBJECT_COLOURS[index % SUBJECT_COLOURS.length]!;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name;
}

export function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark" aria-hidden="true">
        L
      </div>
      <span>linkedIt</span>
    </div>
  );
}

export function Avatar({ name, src, size = 48 }: { name: string; src?: string | null; size?: number }) {
  return (
    <div className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {src ? <img src={src} alt="" referrerPolicy="no-referrer" /> : <span aria-hidden="true">{initials(name)}</span>}
    </div>
  );
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Icon = {
  back: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth={2.2}>
      <path d="M15 6l-6 6 6 6" />
    </svg>
  ),
  close: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth={2.2}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  ),
  clock: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" {...stroke} stroke="var(--ring-b)" strokeWidth={2.2}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M9 2h6" />
    </svg>
  ),
  flame: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="var(--ring-a)" aria-hidden="true">
      <path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z" />
    </svg>
  ),
  lock: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" {...stroke} stroke="var(--primary)" style={{ flex: 'none', marginTop: 1 }}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  ),
  history: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2 2M9 2h6" />
    </svg>
  ),
  today: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  ),
  progress: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M3 20h18" />
      <path d="M6 16l4-5 4 3 5-7" />
    </svg>
  ),
  settings: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  ),
  shield: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  project: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18" />
    </svg>
  ),
  check: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth={3.2}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  branch: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 7v10M18 10c0 4-6 3-11.5 7.5" />
    </svg>
  ),
  students: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3 2.4 3 5.2" />
    </svg>
  ),
  inbox: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
      <path d="M3 13l3-8h12l3 8v6H3z" />
      <path d="M3 13h5l1 3h6l1-3h5" />
    </svg>
  ),
  download: () => (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth={2.2}>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  ),
};

// --- Confirmation modal, in place of the browser's confirm box ---

export interface ConfirmOptions {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** For actions that can't be undone, such as deleting the account. */
  danger?: boolean;
  /** When set, Confirm stays off until this exact text is typed: for deleting someone else's account. */
  typeToConfirm?: string;
}

function ConfirmDialog({ title, body, confirmLabel, cancelLabel = 'Cancel', danger = false, typeToConfirm, onClose }: ConfirmOptions & { onClose: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');
  const blocked = typeToConfirm !== undefined && typed.trim() !== typeToConfirm.trim();
  const id = useId();
  /** Where the press began: only one that starts and ends on the backdrop cancels, not a drag out of the box. */
  const pressedOn = useRef<EventTarget | null>(null);
  // A modal <dialog> keeps focus inside, dims the page and closes on Escape. It is removed rather than
  // closed, so give focus back to whatever opened it (the browser only does that on close()).
  useEffect(() => {
    const d = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (d && !d.open) d.showModal();
    return () => {
      if (d?.open) d.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={`${id}-title`}
      aria-describedby={body ? `${id}-body` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose(false);
      }}
      onPointerDown={(e) => {
        pressedOn.current = e.target;
      }}
      onClick={(e) => {
        // A tap on the dimmed backdrop outside the box is a cancel.
        if (e.target === e.currentTarget && pressedOn.current === e.currentTarget) onClose(false);
      }}
    >
      <div className="modal-box">
        <h2 id={`${id}-title`} className="modal-title">
          {title}
        </h2>
        {body && (
          <div id={`${id}-body`} className="modal-body">
            {body}
          </div>
        )}
        {typeToConfirm !== undefined && (
          <div className="field">
            <label htmlFor={`${id}-type`}>Type “{typeToConfirm}” to confirm</label>
            <input id={`${id}-type`} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" autoFocus onClick={() => onClose(false)}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={blocked} onClick={() => onClose(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/**
 * Asks in a modal: `const [dialog, confirm] = useConfirm();` render `dialog`, then `if (await confirm({...}))`.
 * Cancel has the focus first, so Enter never confirms by accident.
 */
export function useConfirm(): [ReactNode, (options: ConfirmOptions) => Promise<boolean>] {
  const [open, setOpen] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => setOpen({ options, resolve })), []);
  const dialog = open ? (
    <ConfirmDialog
      {...open.options}
      onClose={(ok) => {
        open.resolve(ok);
        setOpen(null);
      }}
    />
  ) : null;
  return [dialog, confirm];
}

const TABS = [
  { to: '/today', label: 'Today', icon: Icon.today },
  { to: '/project', label: 'Project', icon: Icon.project },
  { to: '/progress', label: 'Progress', icon: Icon.progress },
  { to: '/settings', label: 'Settings', icon: Icon.settings },
];

/** Students' tabs: Today, their test history, their tutor and Settings. */
const STUDENT_TABS = [TABS[0]!, { to: '/history', label: 'History', icon: Icon.history }, { to: '/my-tutor', label: 'Tutor', icon: Icon.students }, TABS[3]!];

/** Tutors' tabs: their students, change requests and Settings. */
const TUTOR_TABS = [{ to: '/students', label: 'Students', icon: Icon.students }, { to: '/requests', label: 'Requests', icon: Icon.inbox }, TABS[3]!];

const ADMIN_TAB = { to: '/admin', label: 'Admin', icon: Icon.shield };

/** Set from the signed-in account: admins get an Admin tab before Settings, whichever tabs they see. */
let adminTab = false;
export function setAdminTab(on: boolean) {
  adminTab = on;
}

export function TabBar({ current, student = false, tutor = false }: { current: string; student?: boolean; tutor?: boolean }) {
  const base = tutor ? TUTOR_TABS : student ? STUDENT_TABS : TABS;
  const tabs = adminTab ? [...base.slice(0, -1), ADMIN_TAB, base[base.length - 1]!] : base;
  return (
    <nav className="tabbar" aria-label="Main">
      {/* Shown only on wide screens, where the tab bar becomes a sidebar. */}
      <div className="tabbar-brand" aria-hidden="true">
        <Brand />
      </div>
      {tabs.map(({ to, label, icon: I }) => (
        <Link key={to} to={to} aria-current={current === to ? 'page' : undefined}>
          <I />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function StepHeader({ step, of, back }: { step: number; of: number; back: string }) {
  return (
    <div className="steps">
      <Link to={back} className="icon-btn" aria-label="Back">
        <Icon.back />
      </Link>
      <div className="track" aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={i < step ? 'on' : ''} />
        ))}
      </div>
      <span className="label muted">
        {step} of {of}
      </span>
    </div>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  label,
  step = 1,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
  /** How far one press moves, kept within min and max. */
  step?: number;
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function BarRow({ label, percent, colour, value, wide = false }: { label: string; percent: number; colour: string; value: ReactNode; wide?: boolean }) {
  return (
    <div className={`bar-row${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      <div className="bar" aria-hidden="true">
        <div style={{ width: `${Math.max(0, Math.min(100, percent))}%`, background: colour }} />
      </div>
      <span style={{ textAlign: 'right' }}>{value}</span>
    </div>
  );
}

export function ScoreRing({ percent, size = 104 }: { percent: number; size?: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox="0 0 132 132" role="img" aria-label={`${percent} percent`} style={{ flex: 'none' }}>
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--soft)" strokeWidth="12" />
      <circle
        cx="66"
        cy="66"
        r={r}
        fill="none"
        stroke="var(--ring-b)"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - percent / 100)}
        transform="rotate(-90 66 66)"
      />
      <text x="66" y="74" textAnchor="middle" fontFamily="'Edu VIC WA NT Hand', sans-serif" fontSize="28" fontWeight="700" fill="var(--text)">
        {percent}%
      </text>
    </svg>
  );
}

/** The linkedIt loader: two rings glide in on an arc and link up, then fade and go again. */
export function Loading({ label = 'Loading' }: { label?: string }) {
  // When the page arrives, leave a dark veil that fades out, so the loader dissolves into the page.
  useEffect(
    () => () => {
      const veil = document.createElement('div');
      veil.className = 'loader-veil';
      document.body.appendChild(veil);
      window.setTimeout(() => veil.remove(), 600);
    },
    [],
  );
  return (
    <div className="loader" aria-busy="true">
      <svg className="loader-mark" viewBox="-195 -110 390 220" aria-hidden="true">
        <g className="loader-pair">
          {/* Each ring moves sideways and up-and-down on separate layers, so its path is one smooth arc. */}
          <g className="loader-bx">
            <g className="loader-y">
              <circle cx="32" cy="0" r="46" fill="none" stroke="var(--ring-b)" strokeWidth="14" />
            </g>
          </g>
          <g className="loader-ax">
            <g className="loader-y">
              <circle cx="-32" cy="0" r="46" fill="none" stroke="var(--ring-a)" strokeWidth="14" />
              {/* Hides the teal ring under the orange one at the top, so the two read as linked. */}
              <path className="loader-link" d="M -14.8 -42.7 A 46 46 0 0 1 10.0 -18.7" fill="none" stroke="var(--ring-a)" strokeWidth="14" />
            </g>
          </g>
        </g>
      </svg>
      <div className="loader-text">
        <div className="loader-name">linkedIt</div>
        <div className="loader-status" role="status">
          {label}
          <span className="loader-dot" />
          <span className="loader-dot" />
          <span className="loader-dot" />
        </div>
      </div>
    </div>
  );
}

export function Failed({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="screen">
      <div className="body">
        <p className="error" role="alert">
          Something went wrong.
        </p>
        {onRetry && (
          <button className="btn btn-secondary btn-inline" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
