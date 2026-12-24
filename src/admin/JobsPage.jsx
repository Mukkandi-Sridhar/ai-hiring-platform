import { useState } from 'react';
import { ExternalLink, FlaskConical, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Button, Dialog, Empty, Field, IconButton, Notice, buttonClass } from '../components/ui';
import { plural } from '../lib/format';
import { MAX_CHARS, MIN_CHARS, readResume } from '../lib/resume';
import { PageHeader, ScreeningResult } from './parts';
import { useWorkspace } from './workspace';

const BLANK = {
  title: '', type: 'Full-time', location: 'Remote', description: '', skills: [], isOpen: true,
  criteria: [{ name: '', weight: 3, guide: '' }],
};
const cleanCriteria = criteria => criteria.map(c => ({ name: c.name.trim(), weight: c.weight, guide: c.guide.trim() }));

/** Tries the current criteria on a pasted resume. Nothing is saved. */
function TestBench({ job, ready }) {
  const { request, aiEnabled } = useWorkspace();
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function attempt(work) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }
  const test = () => attempt(async () => setResult(await request('POST', '/admin/jobs/test', {
    title: job.title.trim(), criteria: cleanCriteria(job.criteria), resumeText: text,
  })));

  if (!aiEnabled) return <Notice>AI screening is off. Add GROQ_API_KEY on the server to try these criteria.</Notice>;
  return (
    <div className="space-y-3">
      <Field label="Sample resume" hint="Used for this test only, never saved. Counts towards the daily AI limit.">
        {p => <textarea {...p} rows={6} maxLength={MAX_CHARS} value={text} onChange={e => setText(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" busy={busy} disabled={!ready || text.trim().length < MIN_CHARS} onClick={test}><FlaskConical size={14} aria-hidden /> Run test</Button>
        <label className={`${buttonClass('quiet', 'sm')} cursor-pointer focus-within:outline-2`}>Read from a file
          <input type="file" className="sr-only" accept=".pdf,.docx" onChange={e => {
            const file = e.target.files[0];
            e.target.value = '';
            if (file) attempt(async () => setText(await readResume(file)));
          }} />
        </label>
        {!ready && <span className="text-[13px] text-muted">Finish the title and criteria first.</span>}
      </div>
      {error && <Notice tone="bad">{error}</Notice>}
      {result && <div className="enter pt-3"><ScreeningResult {...result} /></div>}
    </div>
  );
}

function JobEditor({ job: initial, onClose }) {
  const { run } = useWorkspace();
  const [job, setJob] = useState(initial);
  const [skills, setSkills] = useState(initial.skills.join(', '));
  const [busy, setBusy] = useState(false);
  const set = patch => setJob({ ...job, ...patch });
  const setCriterion = (i, patch) => set({ criteria: job.criteria.map((c, n) => (n === i ? { ...c, ...patch } : c)) });
  const bind = key => ({ value: job[key], onChange: e => set({ [key]: e.target.value }) });

  const total = job.criteria.reduce((sum, c) => sum + c.weight, 0);
  const ready = job.title.trim().length > 1 && job.criteria.every(c => c.name.trim() && c.guide.trim());

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const { id, title, type, location, description, isOpen } = job;
    const saved = await run('POST', '/admin/jobs', {
      id, title, type, location, description, isOpen, criteria: cleanCriteria(job.criteria),
      skills: [...new Set(skills.split(',').map(s => s.trim()).filter(Boolean))].slice(0, 12),
    }, 'Role saved');
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <Dialog wide title={initial.id ? `Edit ${initial.title}` : 'New role'} onClose={onClose} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button type="submit" form="job-form" variant="primary" busy={busy}>Save role</Button>
    </>}>
      <form id="job-form" onSubmit={save} className="space-y-5">
        <Field label="Title">{p => <input {...p} {...bind('title')} required minLength={2} maxLength={100} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">{p => <input {...p} {...bind('type')} required maxLength={40} />}</Field>
          <Field label="Location">{p => <input {...p} {...bind('location')} required maxLength={80} />}</Field>
        </div>
        <Field label="Description" hint="What the person will do. Shown on the careers page.">
          {p => <textarea {...p} {...bind('description')} rows={4} required minLength={20} maxLength={2000} />}
        </Field>
        <Field label="Skills" optional hint="Separate with commas. Shown on the careers page.">{p => <input {...p} value={skills} onChange={e => setSkills(e.target.value)} />}</Field>
        <label className="flex items-center gap-2.5 font-medium">
          <input type="checkbox" className="size-4.5 accent-accent" checked={job.isOpen} onChange={e => set({ isOpen: e.target.checked })} /> Open for applications
        </label>
        <fieldset className="border-t pt-5">
          <legend className="sr-only">Screening criteria</legend>
          <h3 className="text-base">Screening criteria</h3>
          <p className="mt-1 text-sm text-muted">What the AI looks for. Describe work a resume can show. Applicants never see this.</p>
          <ul className="mt-4 space-y-4">
            {job.criteria.map((c, i) => (
              <li key={i} className="rounded-xl bg-sunken p-4">
                <div className="flex items-end gap-2">
                  <div className="flex-1"><Field label="Name">{p => <input {...p} value={c.name} required maxLength={80} onChange={e => setCriterion(i, { name: e.target.value })} />}</Field></div>
                  <Field label={`Weight (${Math.round((c.weight / total) * 100)}%)`}>
                    {p => <select {...p} value={c.weight} onChange={e => setCriterion(i, { weight: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select>}
                  </Field>
                  <IconButton label={`Remove ${c.name || 'criterion'}`} variant="danger" className="mb-0.5" disabled={job.criteria.length === 1}
                    onClick={() => set({ criteria: job.criteria.filter((_, n) => n !== i) })}><Trash2 size={16} /></IconButton>
                </div>
                <div className="mt-3"><Field label="What good evidence looks like">{p => <input {...p} value={c.guide} required maxLength={300} onChange={e => setCriterion(i, { guide: e.target.value })} />}</Field></div>
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-3" disabled={job.criteria.length >= 8} onClick={() => set({ criteria: [...job.criteria, { name: '', weight: 3, guide: '' }] })}>
            <Plus size={14} aria-hidden /> Add criterion
          </Button>
        </fieldset>
      </form>
      <section className="mt-6 border-t pt-5">
        <h3 className="mb-3 text-base">Try it out</h3>
        <TestBench job={job} ready={ready} />
      </section>
    </Dialog>
  );
}

export default function JobsPage() {
  const { jobs, applications } = useWorkspace();
  const [editing, setEditing] = useState(null);
  const counts = Object.groupBy(applications, a => a.jobId);
  return (
    <>
      <PageHeader title="Jobs"><Button variant="primary" onClick={() => setEditing(BLANK)}><Plus size={16} aria-hidden /> New role</Button></PageHeader>
      {jobs.length === 0 ? <Empty title="No roles yet">Add your first role to start taking applications.</Empty> : (
        <ul className="divide-y rounded-xl border bg-surface">
          {jobs.map(job => (
            <li key={job.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
              <div className="min-w-0 flex-1 basis-60">
                <h2 className="flex flex-wrap items-center gap-2 text-base">{job.title} <Badge tone={job.isOpen ? 'accent' : 'neutral'}>{job.isOpen ? 'Open' : 'Closed'}</Badge></h2>
                <p className="mt-1 text-sm text-muted">{job.type}, {job.location}. {plural(counts[job.id]?.length ?? 0, 'candidate')}.</p>
                <p className="mt-1 text-sm text-muted">Looks for {job.criteria.map(c => c.name).join(', ')}</p>
              </div>
              {job.isOpen && <a href={`/jobs/${job.slug}`} target="_blank" rel="noreferrer" className={buttonClass('quiet', 'sm')}><ExternalLink size={14} aria-hidden /> View</a>}
              <Button size="sm" onClick={() => setEditing(job)}><Pencil size={14} aria-hidden /> Edit</Button>
            </li>
          ))}
        </ul>
      )}
      {editing && <JobEditor job={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
