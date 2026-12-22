import { classesFor, COUNTRIES, examName, examsFor, type Exam } from '@linkedit/core';

// Country, region, class and exams: sign-up's first step (S2) and Settings › Profile share it.

export interface ProfileValue {
  country: string;
  region: string | null;
  /** '' until chosen. */
  classId: string;
  examIds: string[];
}

/**
 * The value with a region or class that no longer fits dropped. Exams are kept: one no longer offered
 * stays ticked under "No longer offered" until the student unticks it, so nothing vanishes unseen.
 */
export function fitProfile(v: ProfileValue): ProfileValue {
  const country = COUNTRIES.find((c) => c.name === v.country);
  const region = country?.regions?.includes(v.region ?? '') ? v.region : null;
  const classes = country?.regions && !region ? [] : classesFor(v.country, region);
  const classId = classes.some((c) => c.id === v.classId) ? v.classId : '';
  return { country: v.country, region, classId, examIds: v.examIds };
}

/** The exams the student holds that their class doesn't offer. */
export function staleExams(v: ProfileValue): string[] {
  const offered = v.classId ? examsFor(v.country, v.region, v.classId).map((e) => e.id) : [];
  return v.examIds.filter((id) => !offered.includes(id));
}

/** Exams grouped by who sets them, in catalogue order. */
function byBody(exams: Exam[]): [string, Exam[]][] {
  const groups = new Map<string, Exam[]>();
  for (const e of exams) groups.set(e.body, [...(groups.get(e.body) ?? []), e]);
  return [...groups];
}

export function ProfilePicker({ value, onChange }: { value: ProfileValue; onChange: (v: ProfileValue) => void }) {
  const country = COUNTRIES.find((c) => c.name === value.country) ?? COUNTRIES[0]!;
  const needsRegion = Boolean(country.regions);
  const classes = needsRegion && !value.region ? [] : classesFor(country.name, value.region);
  const exams = value.classId ? examsFor(country.name, value.region, value.classId) : [];
  // A retired or out-of-place exam a student chose earlier, shown so they know to replace it.
  const stale = staleExams(value);

  const toggleExam = (id: string) =>
    onChange({ ...value, examIds: value.examIds.includes(id) ? value.examIds.filter((e) => e !== id) : [...value.examIds, id] });

  const choice = (id: string, name: string, note: string) => (
    <button key={id} type="button" className="choice" aria-pressed={value.examIds.includes(id)} onClick={() => toggleExam(id)}>
      <span style={{ flex: 1 }}>
        <b style={{ fontSize: 15 }}>{name}</b>
        <br />
        <span className="muted" style={{ fontSize: 12.5 }}>
          {note}
        </span>
      </span>
      <span className="tick" aria-hidden="true" />
    </button>
  );

  return (
    <>
      <div className="label" id="country-label">
        Country
      </div>
      <div role="radiogroup" aria-labelledby="country-label" className="chips">
        {COUNTRIES.map((c) => (
          <button
            key={c.name}
            type="button"
            role="radio"
            aria-checked={c.name === country.name}
            className="chip"
            onClick={() => c.name !== country.name && onChange({ country: c.name, region: null, classId: '', examIds: [] })}
          >
            {c.name}
          </button>
        ))}
      </div>
      {needsRegion && (
        <div className="field">
          <label className="label" htmlFor="region-select">
            {country.regionLabel}
          </label>
          <select
            id="region-select"
            className="input"
            value={value.region ?? ''}
            onChange={(e) => onChange(fitProfile({ ...value, region: e.target.value || null }))}
          >
            <option value="">Choose…</option>
            {country.regions!.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      )}
      {classes.length > 0 && (
        <>
          <div className="label" id="class-label">
            Class
          </div>
          <div role="radiogroup" aria-labelledby="class-label" className="chips">
            {classes.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={c.id === value.classId}
                className="chip"
                onClick={() => onChange(fitProfile({ ...value, classId: c.id, examIds: value.examIds }))}
              >
                {c.label}
              </button>
            ))}
          </div>
        </>
      )}
      {!value.classId && value.examIds.length > 0 && (
        <p className="small muted" style={{ margin: 0 }}>
          Currently preparing for {value.examIds.map(examName).join(', ')}. Choose your{' '}
          {needsRegion && !value.region ? `${country.regionLabel?.toLowerCase()} and class` : 'class'} to see the exams you can sit.
        </p>
      )}
      {value.classId && (
        <>
          <div className="label" id="exams-label">
            Exams{' '}
            <span className="muted" style={{ fontWeight: 600, textTransform: 'none', letterSpacing: 0 }}>
              (choose all that apply)
            </span>
          </div>
          {stale.length > 0 && (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small" role="status" style={{ margin: 0, color: 'var(--warn-ink)' }}>
                No longer offered for your class: {stale.map(examName).join(', ')}. Untick {stale.length > 1 ? 'them' : 'it'} and choose your exact exam below.
              </p>
              {stale.map((id) => choice(id, examName(id), 'No longer offered for your class'))}
            </div>
          )}
          {exams.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              We don’t list exams for this class{value.region ? ` in ${value.region}` : ''} yet. Check your{' '}
              {needsRegion ? `${country.regionLabel?.toLowerCase()} and ` : ''}class.
            </p>
          ) : (
            <div className="stack" role="group" aria-labelledby="exams-label" style={{ gap: 14 }}>
              {byBody(exams).map(([body, list]) => (
                <div key={body} className="stack" style={{ gap: 8 }}>
                  <span className="small muted" style={{ fontWeight: 700 }}>
                    {body}
                  </span>
                  {list.map((e) => choice(e.id, e.name, e.sittings))}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
