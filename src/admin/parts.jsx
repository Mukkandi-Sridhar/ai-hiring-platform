import { Star } from 'lucide-react';
import { Badge, Notice } from '../components/ui';
import { LEVELS, STATUSES } from './workspace';

export const PageHeader = ({ title, children }) => (
  <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-2xl">{title}</h1>
    <div className="flex flex-wrap gap-2">{children}</div>
  </header>
);

export const StatusBadge = ({ status }) => <Badge tone={STATUSES[status].tone}>{STATUSES[status].label}</Badge>;

export function StatusSelect({ value, onChange, ...props }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="input w-auto! py-1.5" {...props}>
      {Object.entries(STATUSES).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
    </select>
  );
}

const SCREENING_LABELS = { pending: 'Waiting', running: 'Reading', failed: 'Not screened', complete: 'Needs a look' };

export function Score({ candidate }) {
  const { score, screeningStatus, screening } = candidate;
  if (score === null) return <span className="text-[13px] text-muted">{SCREENING_LABELS[screeningStatus]}</span>;
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="w-6 text-right font-semibold tabular-nums">{score}</span>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-sunken" aria-hidden>
        <span className="block h-full rounded-full bg-accent" style={{ width: `${score}%` }} />
      </span>
      {screening?.flags?.length > 0 && <Badge tone="warn">Check</Badge>}
    </span>
  );
}

export const Rating = ({ value, onChange }) => (
  <div role="group" aria-label="Your rating" className="flex">
    {[1, 2, 3, 4, 5].map(n => (
      <button key={n} type="button" aria-label={`${n} of 5`} aria-pressed={value === n} onClick={() => onChange(value === n ? null : n)}
        className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:text-accent">
        <Star size={18} className={n <= (value ?? 0) ? 'fill-accent text-accent' : ''} aria-hidden />
      </button>
    ))}
  </div>
);

const FLAGS = {
  manipulation: 'This resume contains text that seems written to influence the AI. Read it yourself before relying on the score.',
  not_resume: 'This does not look like a resume, so it has no score.',
};

/** The evidence behind a score. Used for real candidates and for test runs. */
export function ScreeningResult({ score, screening }) {
  return (
    <div className="space-y-5">
      {screening.flags?.map(flag => <Notice key={flag} tone="warn">{FLAGS[flag]}</Notice>)}
      <div className="flex items-start gap-5">
        {score !== null && <p className="shrink-0 text-5xl font-semibold tracking-tight whitespace-nowrap tabular-nums">{score}<span className="text-base font-normal tracking-normal text-muted"> / 100</span></p>}
        <p className="text-muted">{screening.summary}</p>
      </div>
      <ul className="divide-y border-y">
        {screening.criteria?.map(c => (
          <li key={c.name} className="py-3.5">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-medium">{c.name} <span className="text-[13px] font-normal text-muted">weight {c.weight}</span></h4>
              <span className="flex items-center gap-2 text-[13px] text-muted">
                {LEVELS[c.level]}
                <span className="flex gap-0.5" aria-hidden>
                  {[1, 2, 3, 4].map(n => <span key={n} className={`h-1.5 w-4 rounded-full ${n <= c.level ? 'bg-accent' : 'bg-sunken'}`} />)}
                </span>
              </span>
            </div>
            <p className="mt-1 text-sm text-muted">{c.reason}</p>
            {c.evidence && <p className="mt-1.5 text-sm">“{c.evidence}”</p>}
          </li>
        ))}
      </ul>
      {screening.questions?.length > 0 && (
        <div>
          <h4 className="font-medium">Worth asking</h4>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-muted">{screening.questions.map(q => <li key={q}>{q}</li>)}</ul>
        </div>
      )}
      <p className="text-[13px] text-muted">AI can be wrong. Use this to decide what to read first, not whom to hire.</p>
    </div>
  );
}
