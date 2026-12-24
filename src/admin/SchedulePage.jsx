import { useState } from 'react';
import { Copy, Download, Pencil, Plus, Trash2, UserMinus } from 'lucide-react';
import { Badge, Button, Dialog, Empty, Field, IconButton, useFeedback } from '../components/ui';
import { downloadCsv } from '../lib/download';
import { dayKey, formatDay, formatTime, plural, timeKey, timeZone } from '../lib/format';
import { generateSlots } from '../lib/slots';
import { PageHeader } from './parts';
import { useWorkspace } from './workspace';

const DAY = 86_400_000;

function SlotFields({ form, set }) {
  const { jobs } = useWorkspace();
  const bind = key => ({ value: form[key], onChange: e => set({ [key]: e.target.value }) });
  return <>
    <Field label="Interviewer">{p => <input {...p} {...bind('interviewer')} required maxLength={100} />}</Field>
    <Field label="Meeting link" hint="Candidates see it only after they book.">{p => <input {...p} {...bind('meetingUrl')} type="url" required placeholder="https://" />}</Field>
    <Field label="Role">
      {p => <select {...p} {...bind('jobId')}><option value="">Any role</option>{jobs.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}</select>}
    </Field>
  </>;
}

function AddSlots({ initial, onClose }) {
  const { settings, now, run } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(() => ({
    from: dayKey(Date.now() + DAY), to: dayKey(Date.now() + DAY), start: '10:00', end: '12:00',
    minutes: settings.slotMinutes, gap: 0, weekends: false,
    interviewer: settings.interviewer, meetingUrl: settings.meetingUrl, jobId: '', ...initial,
  }));
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const bind = key => ({ value: form[key], onChange: e => set({ [key]: e.target.value }) });
  const times = generateSlots({ ...form, minutes: Number(form.minutes), gap: Number(form.gap) });
  const summary = times.length > 100 ? 'Add 100 times or fewer at once. Shorten the dates or hours.'
    : times.length ? `${plural(times.length, 'time')}, first ${formatDay(times[0].startsAt)} at ${formatTime(times[0].startsAt)}.`
    : 'No future times fit these settings.';

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const { interviewer, meetingUrl, jobId } = form;
    const saved = await run('POST', '/admin/slots', { interviewer, meetingUrl, jobId: jobId || null, times }, r => `${plural(r.count, 'time')} added`);
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <Dialog title="Add interview times" subtitle={`Your timezone: ${timeZone}`} onClose={onClose} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button type="submit" form="slots-form" variant="primary" busy={busy} disabled={!times.length || times.length > 100}>Add {times.length ? plural(times.length, 'time') : 'times'}</Button>
    </>}>
      <form id="slots-form" onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="First day">{p => <input {...p} type="date" required value={form.from} min={dayKey(now)}
            onChange={e => set({ from: e.target.value, to: e.target.value > form.to ? e.target.value : form.to })} />}</Field>
          <Field label="Last day">{p => <input {...p} {...bind('to')} type="date" required min={form.from} />}</Field>
          <Field label="From">{p => <input {...p} {...bind('start')} type="time" required />}</Field>
          <Field label="Until">{p => <input {...p} {...bind('end')} type="time" required />}</Field>
          <Field label="Minutes each">{p => <input {...p} {...bind('minutes')} type="number" min={10} max={240} required />}</Field>
          <Field label="Break between">{p => <input {...p} {...bind('gap')} type="number" min={0} max={240} required />}</Field>
        </div>
        <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={form.weekends} onChange={e => set({ weekends: e.target.checked })} /> Include weekends</label>
        <SlotFields form={form} set={set} />
        <p role="status" className="rounded-lg bg-sunken px-3.5 py-3 text-sm">{summary}</p>
      </form>
    </Dialog>
  );
}

function EditSlot({ slot, onClose }) {
  const { run } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    day: dayKey(slot.startsAt), start: timeKey(slot.startsAt), end: timeKey(slot.endsAt),
    interviewer: slot.interviewer, meetingUrl: slot.meetingUrl, jobId: slot.jobId ?? '',
  });
  const set = patch => setForm(f => ({ ...f, ...patch }));
  const bind = key => ({ value: form[key], onChange: e => set({ [key]: e.target.value }) });

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const { day, start, end, interviewer, meetingUrl, jobId } = form;
    const saved = await run('PUT', `/admin/slots/${slot.id}`, {
      startsAt: new Date(`${day}T${start}`).toISOString(), endsAt: new Date(`${day}T${end}`).toISOString(),
      interviewer, meetingUrl, jobId: jobId || null,
    }, 'Time updated');
    setBusy(false);
    if (saved) onClose();
  }

  return (
    <Dialog title="Edit time" subtitle={`Your timezone: ${timeZone}`} onClose={onClose} footer={<>
      <Button onClick={onClose}>Cancel</Button>
      <Button type="submit" form="slot-form" variant="primary" busy={busy}>Save</Button>
    </>}>
      <form id="slot-form" onSubmit={save} className="space-y-4">
        {slot.applicationId && <p className="rounded-lg bg-warn-soft px-3.5 py-3 text-sm text-warn">This time is booked. The candidate is not told about changes, so send them a message too.</p>}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Day">{p => <input {...p} {...bind('day')} type="date" required />}</Field>
          <Field label="From">{p => <input {...p} {...bind('start')} type="time" required />}</Field>
          <Field label="Until">{p => <input {...p} {...bind('end')} type="time" required min={form.start} />}</Field>
        </div>
        <SlotFields form={form} set={set} />
      </form>
    </Dialog>
  );
}

const FILTERS = { upcoming: 'Upcoming', booked: 'Booked', free: 'Free', past: 'Past' };

export default function SchedulePage() {
  const { slots, applications, jobsById, now, openCandidate, run } = useWorkspace();
  const { confirm } = useFeedback();
  const [filter, setFilter] = useState('upcoming');
  const [adding, setAdding] = useState(null);
  const [editing, setEditing] = useState(null);
  const people = Object.fromEntries(applications.map(a => [a.id, a]));

  const isPast = s => new Date(s.endsAt) < now;
  const matches = {
    upcoming: s => !isPast(s), booked: s => !isPast(s) && s.applicationId, free: s => !isPast(s) && !s.applicationId, past: isPast,
  };
  const shown = slots.filter(matches[filter]);
  const free = slots.filter(matches.free);
  const days = Object.values(Object.groupBy(filter === 'past' ? shown.toReversed() : shown, s => dayKey(s.startsAt)));

  const duplicate = slot => {
    const day = dayKey(+new Date(slot.startsAt) + 7 * DAY);
    setAdding({
      from: day, to: day, start: timeKey(slot.startsAt), end: timeKey(slot.endsAt), weekends: true,
      minutes: (new Date(slot.endsAt) - new Date(slot.startsAt)) / 60_000,
      interviewer: slot.interviewer, meetingUrl: slot.meetingUrl, jobId: slot.jobId ?? '',
    });
  };
  const remove = async ids => {
    if (ids.length > 1 && !(await confirm({
      title: `Delete ${plural(ids.length, 'free time')}?`, action: 'Delete free times', message: 'Booked interviews are not affected.',
    }))) return;
    run('POST', '/admin/slots/delete', { ids }, r => (r.count ? `${plural(r.count, 'time')} deleted` : 'Already booked, so nothing was deleted'));
  };
  const release = async slot => {
    const name = people[slot.applicationId]?.name;
    if (await confirm({
      title: `Cancel ${name}'s interview?`, action: 'Cancel interview',
      message: 'The time becomes free for others. The candidate is not told automatically, so send them a message.',
    })) run('POST', `/admin/slots/${slot.id}/release`, {}, 'Interview cancelled');
  };
  const exportCsv = () => downloadCsv(`interviews-${dayKey(now)}.csv`, [
    ['Day', 'Start', 'End', 'Timezone', 'Interviewer', 'Role', 'Candidate', 'Email', 'Meeting link'],
    ...shown.map(s => [dayKey(s.startsAt), timeKey(s.startsAt), timeKey(s.endsAt), timeZone, s.interviewer,
      jobsById[s.jobId]?.title ?? 'Any', people[s.applicationId]?.name, people[s.applicationId]?.email, s.meetingUrl]),
  ]);

  return (
    <>
      <PageHeader title="Schedule">
        {free.length > 1 && <Button variant="danger" onClick={() => remove(free.slice(0, 500).map(s => s.id))}>Clear free times</Button>}
        <Button onClick={exportCsv} disabled={!shown.length}><Download size={16} aria-hidden /> Export CSV</Button>
        <Button variant="primary" onClick={() => setAdding({})}><Plus size={16} aria-hidden /> Add times</Button>
      </PageHeader>
      <div role="group" aria-label="Show" className="tabs mb-5 flex gap-1 overflow-x-auto">
        {Object.entries(FILTERS).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}
            className="min-h-9 shrink-0 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-ink aria-pressed:bg-sunken aria-pressed:text-ink">
            {label} <span className="ml-0.5 font-normal tabular-nums text-muted">{slots.filter(matches[key]).length}</span>
          </button>
        ))}
      </div>
      {days.length === 0 ? (
        <Empty title={filter === 'past' ? 'No past interviews' : 'No times here'}>
          {filter === 'past' ? 'Interviews from the last 90 days show up here.' : 'Add times so shortlisted candidates can book an interview.'}
        </Empty>
      ) : days.map(day => (
        <section key={day[0].id} className="mb-7">
          <h2 className="mb-2 text-base">{formatDay(day[0].startsAt)}</h2>
          <ul className="divide-y rounded-xl border bg-surface">
            {day.map(slot => {
              const person = people[slot.applicationId];
              return (
                <li key={slot.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-2.5 pr-2 pl-4">
                  <span className="w-40 font-medium tabular-nums">{formatTime(slot.startsAt)} to {formatTime(slot.endsAt)}</span>
                  <span className="min-w-0 flex-1 basis-44 truncate">
                    {person ? <button type="button" className="font-medium underline underline-offset-4" onClick={() => openCandidate(person.id)}>{person.name}</button> : <Badge>Free</Badge>}
                    <span className="ml-3 text-sm text-muted">{slot.interviewer}{slot.jobId && `, ${jobsById[slot.jobId]?.title} only`}</span>
                  </span>
                  <span className="ml-auto flex">
                    <IconButton label="Repeat next week" onClick={() => duplicate(slot)}><Copy size={16} /></IconButton>
                    {!isPast(slot) && <IconButton label="Edit time" onClick={() => setEditing(slot)}><Pencil size={16} /></IconButton>}
                    {!isPast(slot) && (slot.applicationId
                      ? <IconButton label="Cancel interview" variant="danger" onClick={() => release(slot)}><UserMinus size={16} /></IconButton>
                      : <IconButton label="Delete time" variant="danger" onClick={() => remove([slot.id])}><Trash2 size={16} /></IconButton>)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {adding && <AddSlots initial={adding} onClose={() => setAdding(null)} />}
      {editing && <EditSlot slot={editing} onClose={() => setEditing(null)} />}
    </>
  );
}
