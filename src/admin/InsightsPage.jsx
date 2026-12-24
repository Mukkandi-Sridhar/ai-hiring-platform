import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Notice } from '../components/ui';
import { formatDateTime } from '../lib/format';
import { PageHeader } from './parts';
import { STATUSES, useWorkspace } from './workspace';

const percent = (n, total) => (total ? Math.round((n / total) * 100) : 0);

/** Horizontal bars in one colour, with the number on every row. */
function Bars({ title, note, rows }) {
  const max = Math.max(1, ...rows.map(r => r.count));
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return (
    <section>
      <h2 className="text-base">{title}</h2>
      <p className="mt-0.5 text-sm text-muted">{note}</p>
      <table className="mt-4 w-full">
        <caption className="sr-only">{title}</caption>
        <tbody>
          {rows.map(({ label, count }) => (
            <tr key={label} title={`${label}: ${count} (${percent(count, total)}%)`} className="group">
              <th scope="row" className="w-28 py-1.5 pr-3 text-left text-sm font-normal text-muted group-hover:text-ink">{label}</th>
              <td className="py-1.5"><div className="h-4 rounded-r bg-accent" style={{ width: `${(count / max) * 100}%` }} aria-hidden /></td>
              <td className="w-20 py-1.5 pl-3 text-right text-sm whitespace-nowrap tabular-nums"><span className="font-medium">{count}</span> <span className="text-muted">{percent(count, total)}%</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const ACTIONS = {
  'candidate.invited': 'created a booking link for', 'candidate.deleted': 'deleted a candidate',
  'interview.booked': 'Interview booked by', 'interview.cancelled': 'Interview cancelled by',
  'job.saved': 'saved the role', 'slots.created': 'added interview times:', 'slot.updated': 'edited an interview time for',
  'slot.released': 'cancelled an interview', 'slots.deleted': 'deleted free times:', 'settings.saved': 'changed settings',
};
function describe({ actor, action, detail }) {
  const [subject, verb] = action.split('.');
  const phrase = ACTIONS[action] ?? (subject === 'candidate' ? `moved to ${STATUSES[verb]?.label ?? verb}:` : action);
  const who = detail || (action.endsWith('deleted') || !/( for| by|:)$/.test(phrase) ? '' : 'a deleted candidate');
  return `${actor === 'candidate' ? '' : `${actor} `}${phrase} ${who}`.trim();
}

function Activity() {
  const { request } = useWorkspace();
  const [log, setLog] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    request('GET', '/admin/audit').then(entries => { setLog(entries); setError(''); }, e => setError(e.message));
  }, [request]);
  useEffect(load, [load]);
  if (error) return <Notice tone="bad">{error} <Button size="sm" variant="quiet" onClick={load}>Try again</Button></Notice>;
  if (!log) return <div className="skeleton h-40" role="status" aria-label="Loading" />;
  if (!log.length) return <p className="text-muted">Nothing has happened yet.</p>;
  return (
    <ul className="divide-y rounded-xl border bg-surface">
      {log.map(entry => (
        <li key={entry.id} className="flex flex-wrap justify-between gap-x-6 px-4 py-2.5 text-sm">
          <span className="min-w-0 break-words">{describe(entry)}</span>
          <time dateTime={entry.at} className="text-muted">{formatDateTime(entry.at)}</time>
        </li>
      ))}
    </ul>
  );
}

export default function InsightsPage() {
  const { applications, jobs, slots, now } = useWorkspace();
  const [jobId, setJobId] = useState('');
  const people = jobId ? applications.filter(a => a.jobId === jobId) : applications;
  const scored = people.filter(a => a.score !== null);
  const ids = new Set(people.map(a => a.id));
  const booked = slots.filter(s => ids.has(s.applicationId) && new Date(s.startsAt) > now).length;
  const week = people.filter(a => new Date(a.createdAt) > now - 7 * 86_400_000).length;
  const waiting = people.filter(a => a.status === 'new').length;

  return (
    <>
      <PageHeader title="Insights">
        <select aria-label="Role" className="input w-auto!" value={jobId} onChange={e => setJobId(e.target.value)}>
          <option value="">All roles</option>{jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
      </PageHeader>
      {people.length === 0 ? <Empty title="Nothing to show yet">Numbers appear once people apply.</Empty> : <>
        <dl className="grid grid-cols-2 gap-y-6 border-b pb-8 sm:grid-cols-4">
          {[['Candidates', people.length], ['Applied in the last 7 days', week], ['Waiting for a first look', waiting], ['Upcoming interviews', booked]].map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse justify-end pr-4"><dt className="text-sm text-muted">{label}</dt><dd className="text-3xl font-semibold tracking-tight">{value}</dd></div>
          ))}
        </dl>
        <div className="grid gap-12 py-8 xl:grid-cols-2">
          <Bars title="Where candidates are now" note="Each person is counted once, in their current stage."
            rows={Object.entries(STATUSES).map(([key, s]) => ({ label: s.label, count: people.filter(a => a.status === key).length }))} />
          <Bars title="AI scores" note={`${scored.length} of ${people.length} candidates have a score.`}
            rows={[[80, 100], [60, 79], [40, 59], [20, 39], [0, 19]].map(([low, high]) => ({
              label: `${low} to ${high}`, count: scored.filter(a => a.score >= low && a.score <= high).length }))} />
        </div>
      </>}
      <h2 className="mt-4 mb-3 text-base">Recent activity</h2>
      <Activity />
    </>
  );
}
