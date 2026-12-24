import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ExternalLink, Mail, Sparkles, Trash2 } from 'lucide-react';
import { Button, Dialog, Field, Notice, useFeedback } from '../components/ui';
import { formatDate, formatDateTime, timeZone } from '../lib/format';
import MessageDialog from './MessageDialog';
import { Rating, ScreeningResult, StatusSelect } from './parts';
import { useStatusChange, useWorkspace } from './workspace';

/** Saves after a pause in typing, and on close, so notes are never lost. */
function Notes({ candidate }) {
  const { updateCandidates } = useWorkspace();
  const [text, setText] = useState(candidate.notes);
  const unsaved = useRef(null);
  const save = useRef(null);
  useEffect(() => {
    save.current = () => {
      if (unsaved.current === null) return;
      updateCandidates([candidate.id], { notes: unsaved.current });
      unsaved.current = null;
    };
  });
  useEffect(() => {
    const timer = setTimeout(() => save.current(), 800);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => save.current(), []);

  return (
    <Field label="Notes" hint="Saved as you type. Only the hiring team sees them.">
      {p => <textarea {...p} rows={4} maxLength={5000} value={text} onChange={e => { unsaved.current = e.target.value; setText(e.target.value); }} />}
    </Field>
  );
}

function Screening({ candidate }) {
  const { aiEnabled, run } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const { screeningStatus, screening, score, canRetry } = candidate;

  if (screeningStatus === 'complete') return <ScreeningResult score={score} screening={screening} />;
  if (!aiEnabled) return <Notice>AI screening is off. Add GROQ_API_KEY on the server to turn it on.</Notice>;
  if (screeningStatus === 'running') return <Notice>Reading the resume now. This usually takes a few seconds.</Notice>;
  if (!canRetry) return <Notice>This resume was not screened in time, and its text has been erased. Ask the candidate for a copy if you need it.</Notice>;
  return (
    <Notice tone={screeningStatus === 'failed' ? 'warn' : 'neutral'}>
      <p>{screeningStatus === 'failed' ? 'Screening did not finish. That says nothing about the candidate.' : 'This resume has not been screened yet.'}</p>
      <Button size="sm" className="mt-3" busy={busy} onClick={async () => {
        setBusy(true);
        await run('POST', `/admin/applications/${candidate.id}/screen`, {}, 'Screening finished');
        setBusy(false);
      }}><Sparkles size={14} aria-hidden /> Screen now</Button>
    </Notice>
  );
}

export default function CandidateDrawer({ candidate, onClose }) {
  const { jobsById, slots, settings, now, run, updateCandidates } = useWorkspace();
  const { confirm } = useFeedback();
  const changeStatus = useStatusChange();
  const [message, setMessage] = useState(null);
  const [inviting, setInviting] = useState(false);
  const job = jobsById[candidate.jobId];
  const slot = slots.find(s => s.applicationId === candidate.id && new Date(s.endsAt) > now);
  const hasInvite = candidate.inviteExpiresAt && new Date(candidate.inviteExpiresAt) > now;
  const context = { name: candidate.name, jobTitle: job.title, companyName: settings.companyName, slot };

  async function invite() {
    if (hasInvite && !(await confirm({
      title: 'Create a new booking link?', action: 'Create new link',
      message: `The link ${candidate.name} has now will stop working. Any booked time stays booked.`,
    }))) return;
    setInviting(true);
    const result = await run('POST', `/admin/applications/${candidate.id}/invite`, {});
    setInviting(false);
    if (result) setMessage({ template: 'invite', inviteUrl: `${location.origin}/interview#${result.token}` });
  }

  async function remove() {
    const sure = await confirm({
      title: `Delete ${candidate.name}?`, action: 'Delete for good',
      message: 'This erases their details, notes and screening, and frees any booked time. It cannot be undone.',
    });
    if (sure && await run('DELETE', `/admin/applications/${candidate.id}`, {}, 'Candidate deleted')) onClose();
  }

  return (
    <Dialog drawer title={candidate.name} subtitle={`${job.title}, applied ${formatDate(candidate.createdAt)}`} onClose={onClose} footer={<>
      <Button variant="danger" className="mr-auto" onClick={remove}><Trash2 size={16} aria-hidden /> Delete</Button>
      <Button onClick={() => setMessage({ template: slot ? 'reminder' : 'followUp' })}><Mail size={16} aria-hidden /> Write message</Button>
    </>}>
      <div className="space-y-7">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <StatusSelect aria-label="Stage" value={candidate.status} onChange={next => changeStatus([candidate], next)} />
          <Rating value={candidate.rating} onChange={rating => updateCandidates([candidate.id], { rating })} />
        </div>

        <dl className="grid grid-cols-[7rem_1fr] gap-y-2 text-sm">
          <dt className="text-muted">Email</dt>
          <dd className="truncate"><a className="underline underline-offset-4" href={`mailto:${candidate.email}`}>{candidate.email}</a></dd>
          {candidate.profileUrl && <>
            <dt className="text-muted">Profile</dt>
            <dd className="truncate"><a className="inline-flex max-w-full items-center gap-1 underline underline-offset-4" href={candidate.profileUrl} target="_blank" rel="noreferrer">
              <span className="truncate">{candidate.profileUrl.replace(/^https?:\/\//, '')}</span><ExternalLink size={13} className="shrink-0" aria-hidden /></a></dd>
          </>}
          {candidate.graduationYear && <><dt className="text-muted">Graduation</dt><dd>{candidate.graduationYear}</dd></>}
        </dl>

        <section className="rounded-xl bg-sunken p-4">
          <h3 className="text-base">Interview</h3>
          <p className="mt-1 text-sm text-muted">
            {slot ? `Booked for ${formatDateTime(slot.startsAt)} (${timeZone}) with ${slot.interviewer}.`
              : hasInvite ? `Has a booking link until ${formatDate(candidate.inviteExpiresAt)}. No time chosen yet.`
              : 'Create a private link so they can choose a time. This also moves them to Shortlisted.'}
          </p>
          <Button size="sm" variant={hasInvite || slot ? 'secondary' : 'primary'} className="mt-3" busy={inviting} onClick={invite}>
            <CalendarDays size={14} aria-hidden /> {hasInvite ? 'Create a new link' : 'Create booking link'}
          </Button>
        </section>

        <Notes candidate={candidate} />
        <section>
          <h3 className="mb-3 text-base">AI screening</h3>
          <Screening candidate={candidate} />
        </section>
      </div>
      {message && <MessageDialog candidate={candidate} initial={message.template} context={{ ...context, inviteUrl: message.inviteUrl }} onClose={() => setMessage(null)} />}
    </Dialog>
  );
}
