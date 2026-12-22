import { useState } from 'react';
import type { PassMarksChange, PassMarksData, ResultsRange, SubjectResultsData } from './api';
import { ratingClass, ratingText } from './rating-text';
import { Failed, Loading, Stepper, subjectColour } from './ui';
import { useLoad } from './useLoad';

// A student's results by subject and topic against their pass marks, and the editor tutors and admins set
// those marks with. Shown on the student's history, the tutor's student page and the admin's user page.

const RANGES: { id: ResultsRange; label: string }[] = [
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];

export function SubjectResults({
  load,
  who = 'You',
  version = 0,
}: {
  load: (range: ResultsRange) => Promise<SubjectResultsData>;
  who?: string;
  /** Bumped when the pass marks change, so the results are read again. */
  version?: number;
}) {
  const [range, setRange] = useState<ResultsRange>('30d');
  const results = useLoad(() => load(range), [range, version]);
  return (
    <section className="results-view" aria-label="Results by subject">
      <div className="chips" role="group" aria-label="Results from">
        {RANGES.map((r) => (
          <button key={r.id} type="button" className="chip" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
            {r.label}
          </button>
        ))}
      </div>
      {results.status === 'loading' && <Loading label="Loading results" />}
      {results.status === 'error' && <Failed onRetry={results.reload} />}
      {results.status === 'ready' && <ResultsBody r={results.data} who={who} allTime={range === 'all'} />}
    </section>
  );
}

function ResultsBody({ r, who, allTime }: { r: SubjectResultsData; who: string; allTime: boolean }) {
  const o = r.overall;
  if (o.answered === 0) {
    return (
      <p className="muted" style={{ fontSize: 14 }}>
        {allTime ? `${who === 'You' ? 'Your' : `${who}’s`} finished tests show here, by subject and topic.` : 'No finished tests in the last 30 days.'}
      </p>
    );
  }
  return (
    <>
      <div className="card results-summary">
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div className="stat-value">{o.percent}%</div>
            <div className="small muted">
              {o.testsPassed} of {o.testsTaken} tests passed · pass mark {r.passMark}%
            </div>
          </div>
          <span className={ratingClass(o.rating)}>{ratingText(o.rating)}</span>
        </div>
      </div>
      {r.subjects.map((s, i) => (
        <details key={s.id} className="card subject-result">
          <summary>
            <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <b>{s.name}</b>
              <span className={ratingClass(s.rating)}>{ratingText(s.rating)}</span>
            </div>
            <div className="row" style={{ gap: 10 }}>
              <div className="bar" aria-hidden="true" style={{ flex: 1 }}>
                <div style={{ width: `${Math.max(0, Math.min(100, s.percent ?? 0))}%`, background: subjectColour(i) }} />
              </div>
              <b>{s.percent ?? 0}%</b>
            </div>
            <span className="small muted">
              {s.answered} answered · pass mark {s.passMark}% · {s.topics.length} {s.topics.length === 1 ? 'topic' : 'topics'}
            </span>
          </summary>
          <ul className="topic-results">
            {s.topics.map((t) => (
              <li key={t.name}>
                <span className={t.passed ? 'topic-mark pass' : 'topic-mark fail'} aria-label={t.passed ? 'Passed' : 'Below the pass mark'}>
                  {t.passed ? '✓' : '✗'}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>{t.name}</span>
                <span className="small muted">{t.answered} q</span>
                <b>{t.percent ?? 0}%</b>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </>
  );
}

/** One mark in the editor: a number, or null to use the next one up. */
function MarkRow({
  label,
  hint,
  value,
  fallback,
  onChange,
}: {
  label: string;
  hint: string;
  value: number | null;
  fallback: number;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="list-row">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="title">{label}</div>
        <div className="small muted">{value === null ? hint : `Set to ${value}%`}</div>
      </div>
      {value === null ? (
        <button type="button" className="link-btn" onClick={() => onChange(fallback)}>
          Set
        </button>
      ) : (
        <div className="row" style={{ gap: 8 }}>
          <Stepper label={`${label} pass mark`} value={value} min={1} max={100} step={5} onChange={onChange} />
          <button type="button" className="link-btn" aria-label={`Clear the ${label} pass mark`} onClick={() => onChange(null)}>
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

/** Tutors and admins set a student's pass marks: for all subjects, and for any one subject. Saved together. */
export function PassMarksEditor({
  load,
  save,
  onSaved,
}: {
  load: () => Promise<PassMarksData>;
  save: (change: PassMarksChange) => Promise<PassMarksData>;
  onSaved?: () => void;
}) {
  const data = useLoad(load);
  // What the server last returned: the page's load, then each save's answer, so a save needs no second read.
  const [last, setLast] = useState<PassMarksData | null>(null);
  const [draft, setDraft] = useState<PassMarksData | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (data.status === 'loading') return <Loading label="Loading pass marks" />;
  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  const saved = last ?? data.data;
  const m = draft ?? saved;
  const allMark = m.all ?? m.default;
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);

  const edit = (next: PassMarksData) => {
    setDraft(next);
    setStatus(null);
  };

  async function submit() {
    if (!draft) return;
    setSaving(true);
    try {
      // Only what changed, so marks nobody touched keep who set them and when.
      const change: PassMarksChange = {};
      if (draft.all !== saved.all) change.all = draft.all;
      const subjects = draft.subjects.filter((s) => s.passMark !== saved.subjects.find((x) => x.id === s.id)?.passMark);
      if (subjects.length) change.subjects = Object.fromEntries(subjects.map((s) => [s.id, s.passMark]));
      const result = await save(change);
      setLast(result);
      setDraft(null);
      onSaved?.();
      setStatus('Saved. Results use the new marks straight away.');
    } catch {
      setStatus('Couldn’t save the pass marks. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-label="Pass marks">
      <div className="list">
        <MarkRow label="All subjects" hint={`Uses the default, ${m.default}%`} value={m.all} fallback={m.default} onChange={(all) => edit({ ...m, all })} />
        {m.subjects.map((s) => (
          <MarkRow
            key={s.id}
            label={s.name}
            hint={`Uses ${m.all === null ? 'the default' : 'the all-subjects mark'}, ${allMark}%`}
            value={s.passMark}
            fallback={allMark}
            onChange={(passMark) => edit({ ...m, subjects: m.subjects.map((x) => (x.id === s.id ? { ...x, passMark } : x)) })}
          />
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        <button type="button" className="btn btn-primary" disabled={!changed || saving} onClick={() => void submit()}>
          {saving ? 'Saving…' : 'Save pass marks'}
        </button>
        {status && <span className="small muted">{status}</span>}
      </div>
    </section>
  );
}

/** A student's results with the pass-mark editor below them; saving marks re-reads the results. */
export function ResultsAndPassMarks({
  who,
  loadResults,
  loadMarks,
  saveMarks,
}: {
  who: string;
  loadResults: (range: ResultsRange) => Promise<SubjectResultsData>;
  loadMarks: () => Promise<PassMarksData>;
  saveMarks: (change: PassMarksChange) => Promise<PassMarksData>;
}) {
  const [version, setVersion] = useState(0);
  return (
    <>
      <h2 className="label muted">Results by subject</h2>
      <SubjectResults load={loadResults} who={who} version={version} />
      <h2 className="label muted">Pass marks</h2>
      <PassMarksEditor load={loadMarks} save={saveMarks} onSaved={() => setVersion((v) => v + 1)} />
    </>
  );
}
