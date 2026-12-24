import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Download, Video } from 'lucide-react';
import { Mark, usePageTitle } from '../components/SiteLayout';
import { Button, Empty, Notice, buttonClass, useFeedback } from '../components/ui';
import { api } from '../lib/api';
import { downloadIcs, googleCalendarUrl } from '../lib/download';
import { dayKey, formatDay, formatShortDay, formatTime, timeZone } from '../lib/format';

function Booking({ data, onReschedule, onCancel, busy }) {
  const { booking } = data;
  const event = { ...booking, title: `${data.jobTitle} interview with ${data.companyName}` };
  return (
    <section className="enter mt-10 rounded-2xl border bg-surface">
      <div className="p-6 sm:p-8">
        <p className="font-medium text-accent">Your interview is booked</p>
        <h2 className="mt-2 text-3xl">{formatDay(booking.startsAt)}</h2>
        <p className="mt-1 text-xl">{formatTime(booking.startsAt)} to {formatTime(booking.endsAt)}</p>
        <p className="mt-2 text-muted">{timeZone} time, with {booking.interviewer}</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <a href={booking.meetingUrl} target="_blank" rel="noreferrer" className={buttonClass('primary')}><Video size={16} aria-hidden /> Open meeting link</a>
          <a href={googleCalendarUrl(event)} target="_blank" rel="noreferrer" className={buttonClass()}><CalendarPlus size={16} aria-hidden /> Google Calendar</a>
          <Button onClick={() => downloadIcs(event)}><Download size={16} aria-hidden /> Apple or Outlook</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-6 py-4 sm:px-8">
        <p className="text-sm text-muted">Plans changed?</p>
        <div className="flex gap-1">
          <Button variant="quiet" onClick={onReschedule}>Pick another time</Button>
          <Button variant="danger" busy={busy} onClick={onCancel}>Cancel interview</Button>
        </div>
      </div>
    </section>
  );
}

function SlotPicker({ data, onBook, busy, onBack }) {
  const days = useMemo(() => Object.entries(Object.groupBy(data.slots, s => dayKey(s.startsAt))), [data.slots]);
  const [day, setDay] = useState('');
  const [slotId, setSlotId] = useState('');
  const current = days.find(([key]) => key === day) ?? days[0];
  const slot = current?.[1].find(s => s.id === slotId);

  if (!current) {
    return (
      <div className="mt-10">
        <Empty title="No free times right now" action={onBack && <Button onClick={onBack}>Keep my current time</Button>}>
          New times are added regularly. Come back to this link later{data.contactEmail && `, or write to ${data.contactEmail}`}.
        </Empty>
      </div>
    );
  }
  return (
    <section className="mt-10">
      <div role="group" aria-label="Day" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-2">
        {days.map(([key, slots]) => (
          <button key={key} type="button" aria-pressed={key === current[0]} onClick={() => { setDay(key); setSlotId(''); }}
            className="shrink-0 rounded-lg border bg-surface px-4 py-2.5 font-medium transition-colors hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent">
            {formatShortDay(slots[0].startsAt)}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Time" className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {current[1].map(s => (
          <button key={s.id} type="button" aria-pressed={s.id === slotId} onClick={() => setSlotId(s.id)}
            className="rounded-lg border bg-surface px-3 py-3 text-left transition-colors hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft">
            <span className="block font-semibold">{formatTime(s.startsAt)}</span>
            <span className="block truncate text-[13px] text-muted">{s.interviewer}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">Times are in your timezone, {timeZone}.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="primary" size="lg" disabled={!slot} busy={busy} onClick={() => onBook(slot.id)}>
          {slot ? `Book ${formatShortDay(slot.startsAt)}, ${formatTime(slot.startsAt)}` : 'Choose a time'}
        </Button>
        {onBack && <Button size="lg" variant="quiet" onClick={onBack}>Keep my current time</Button>}
      </div>
    </section>
  );
}

export default function InterviewPage() {
  // The token sits after the # so it never reaches server logs or other sites.
  const [headers] = useState(() => ({ 'X-Invite': location.hash.slice(1) }));
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const { confirm } = useFeedback();
  usePageTitle(data ? `Interview with ${data.companyName}` : 'Your interview');

  const load = useCallback(
    () => api('GET', '/interview', undefined, headers).then(next => { setData(next); setError(null); }, setError),
    [headers],
  );
  useEffect(() => { load(); }, [load]);

  async function act(path, body) {
    setBusy(true);
    setNotice('');
    try {
      setData(await api('POST', path, body, headers));
      setChanging(false);
    } catch (e) {
      setNotice(e.message);
      if (e.status === 409 || e.status === 401) await load(); // the list was out of date
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const sure = await confirm({
      title: 'Cancel this interview?', action: 'Cancel interview',
      message: 'The time goes back to other candidates. You can still use this link to book another one.',
    });
    if (sure) act('/interview/cancel');
  }

  return (
    <div className="mx-auto min-h-dvh max-w-3xl px-5 py-6">
      <div className="flex items-center gap-2.5 font-semibold"><Mark />{data?.companyName ?? 'Your interview'}</div>
      {error ? (
        <div className="mt-16">
          <Empty title={error.status === 401 ? 'This link no longer works' : 'This page did not load'}
            action={error.status !== 401 && <Button onClick={load}>Try again</Button>}>{error.message}</Empty>
        </div>
      ) : !data ? (
        <div className="mt-16 space-y-4" role="status" aria-label="Loading"><div className="skeleton h-10 w-2/3" /><div className="skeleton h-40" /></div>
      ) : (
        <main className="mt-14">
          <h1 className="text-4xl tracking-[-.03em]">Hi {data.name.split(' ')[0]}, let's talk</h1>
          <p className="mt-3 text-lg text-muted">
            {data.booking && !changing
              ? `Everything you need for your ${data.jobTitle} interview is here.`
              : `Pick a time for your ${data.jobTitle} interview.`}
          </p>
          {notice && <div className="mt-6"><Notice tone="warn">{notice}</Notice></div>}
          {data.booking && !changing
            ? <Booking data={data} busy={busy} onReschedule={() => setChanging(true)} onCancel={cancel} />
            : <SlotPicker data={data} busy={busy} onBook={slotId => act('/interview/book', { slotId })} onBack={data.booking && (() => setChanging(false))} />}
        </main>
      )}
    </div>
  );
}
