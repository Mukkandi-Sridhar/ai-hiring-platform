import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download } from 'lucide-react';
import { Button, Empty } from '../components/ui';
import { downloadCsv } from '../lib/download';
import { dayKey, formatDate, plural } from '../lib/format';
import { PageHeader, Score, StatusBadge, StatusSelect } from './parts';
import { STATUSES, useStatusChange, useWorkspace } from './workspace';

const PAGE = 50;
const SORTS = {
  createdAt: c => c.createdAt,
  score: c => c.score ?? -1,
  name: c => c.name.toLowerCase(),
};

export default function CandidatesPage() {
  const { applications, jobs, jobsById, openCandidate } = useWorkspace();
  const changeStatus = useStatusChange();
  const [query, setQuery] = useState('');
  const [jobId, setJobId] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState({ key: 'createdAt', down: true });
  const [selected, setSelected] = useState(() => new Set());
  const [shown, setShown] = useState(PAGE);

  const inScope = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return applications.filter(c => {
      const text = `${c.name} ${c.email} ${jobsById[c.jobId]?.title}`.toLowerCase();
      return (!jobId || c.jobId === jobId) && words.every(w => text.includes(w));
    });
  }, [applications, jobsById, query, jobId]);

  const rows = useMemo(() => {
    const value = SORTS[sort.key];
    return inScope.filter(c => !status || c.status === status).toSorted((a, b) => {
      const [x, y] = [value(a), value(b)];
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.down ? -1 : 1);
    });
  }, [inScope, status, sort]);

  const counts = Object.groupBy(inScope, c => c.status);
  const visible = rows.slice(0, shown);
  const chosen = rows.filter(c => selected.has(c.id)); // never acts on rows hidden by a filter
  const allChosen = visible.length > 0 && visible.every(c => selected.has(c.id));

  const toggle = id => setSelected(old => {
    const next = new Set(old);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const exportCsv = () => downloadCsv(`candidates-${dayKey(Date.now())}.csv`, [
    ['Name', 'Email', 'Role', 'Status', 'AI score', 'Rating', 'Graduation year', 'Profile', 'Applied', 'Notes'],
    ...(chosen.length ? chosen : rows).map(c => [c.name, c.email, jobsById[c.jobId]?.title, STATUSES[c.status].label, c.score,
      c.rating, c.graduationYear, c.profileUrl, dayKey(c.createdAt), c.notes]),
  ]);

  const sortHeader = (key, label, className = '') => (
    <th scope="col" className={`px-3 py-2.5 font-medium ${className}`} aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : undefined}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-ink"
        onClick={() => setSort(s => ({ key, down: s.key === key ? !s.down : key !== 'name' }))}>
        {label}{sort.key === key && (sort.down ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />)}
      </button>
    </th>
  );

  if (!applications.length) {
    return <><PageHeader title="Candidates" /><Empty title="No candidates yet">Share your careers page. Applications show up here within seconds.</Empty></>;
  }
  return (
    <>
      <PageHeader title="Candidates">
        <Button onClick={exportCsv} disabled={!rows.length}><Download size={16} aria-hidden /> Export CSV</Button>
      </PageHeader>

      <div role="group" aria-label="Stage" className="tabs -mx-4 mb-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {[['', 'All', inScope.length], ...Object.entries(STATUSES).map(([k, s]) => [k, s.label, counts[k]?.length ?? 0])].map(([key, label, count]) => (
          <button key={key} type="button" aria-pressed={status === key} onClick={() => { setStatus(key); setShown(PAGE); }}
            className="min-h-9 shrink-0 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-sunken aria-pressed:text-ink">
            {label} <span className="ml-0.5 font-normal tabular-nums text-muted">{count}</span>
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <input type="search" aria-label="Search candidates" placeholder="Search by name or email" className="input sm:max-w-xs"
          value={query} onChange={e => { setQuery(e.target.value); setShown(PAGE); }} />
        <select aria-label="Role" className="input sm:w-auto!" value={jobId} onChange={e => { setJobId(e.target.value); setShown(PAGE); }}>
          <option value="">All roles</option>
          {jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
        </select>
      </div>

      {chosen.length > 0 && (
        <div className="enter sticky top-3 z-5 mb-4 flex flex-wrap items-center gap-3 rounded-xl border bg-surface px-4 py-2.5 shadow-pop">
          <span className="font-medium">{chosen.length} selected</span>
          <select aria-label="Move selected to" className="input w-auto! py-1.5" value=""
            onChange={async e => { await changeStatus(chosen, e.target.value); setSelected(new Set()); }}>
            <option value="" disabled>Move to</option>
            {Object.entries(STATUSES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
          <Button size="sm" variant="quiet" className="ml-auto" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}

      {rows.length === 0 ? (
        <Empty title="No matches" action={<Button onClick={() => { setQuery(''); setJobId(''); setStatus(''); }}>Clear filters</Button>}>
          No candidate fits these filters.
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-surface">
          <table className="w-full text-left">
            <thead className="border-b text-[13px] text-muted">
              <tr>
                <th scope="col" className="w-10 py-2.5 pl-4">
                  <input type="checkbox" aria-label="Select all shown" className="block size-4 accent-accent" checked={allChosen}
                    onChange={() => setSelected(allChosen ? new Set() : new Set(visible.map(c => c.id)))} />
                </th>
                {sortHeader('name', 'Name')}
                <th scope="col" className="hidden px-3 py-2.5 font-medium lg:table-cell">Role</th>
                {sortHeader('score', 'AI score', 'hidden sm:table-cell')}
                <th scope="col" className="px-3 py-2.5 font-medium">Stage</th>
                {sortHeader('createdAt', 'Applied', 'hidden xl:table-cell')}
              </tr>
            </thead>
            <tbody className="divide-y">
              {visible.map(c => (
                <tr key={c.id} onClick={() => openCandidate(c.id)} className="cursor-pointer transition-colors hover:bg-sunken/60">
                  <td className="py-3 pl-4" onClick={e => e.stopPropagation()}>
                    <input type="checkbox" aria-label={`Select ${c.name}`} className="block size-4 accent-accent" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                  </td>
                  <td className="w-full max-w-0 px-3 py-3 lg:w-1/2">
                    <button type="button" className="block max-w-full truncate text-left font-medium hover:underline">{c.name}</button>
                    <span className="block truncate text-[13px] text-muted">
                      <span className="lg:hidden">{jobsById[c.jobId]?.title}</span><span className="hidden lg:inline">{c.email}</span>
                    </span>
                    <span className="mt-1 block sm:hidden"><Score candidate={c} /></span>
                  </td>
                  <td className="hidden px-3 py-3 text-sm whitespace-nowrap lg:table-cell">{jobsById[c.jobId]?.title}</td>
                  <td className="hidden px-3 py-3 whitespace-nowrap sm:table-cell"><Score candidate={c} /></td>
                  <td className="px-3 py-3" onClick={e => e.stopPropagation()}>
                    <span className="hidden sm:block"><StatusSelect aria-label={`Stage for ${c.name}`} value={c.status} onChange={next => changeStatus([c], next)} /></span>
                    <span className="sm:hidden"><StatusBadge status={c.status} /></span>
                  </td>
                  <td className="hidden px-3 py-3 text-sm whitespace-nowrap text-muted xl:table-cell">{formatDate(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > shown && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-muted">
          {plural(rows.length - shown, 'more candidate')} <Button onClick={() => setShown(shown + PAGE)}>Show more</Button>
        </div>
      )}
    </>
  );
}
