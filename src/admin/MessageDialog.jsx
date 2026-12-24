import { useState } from 'react';
import { Copy, Mail } from 'lucide-react';
import { Button, Dialog, Field, buttonClass, useFeedback } from '../components/ui';
import { TEMPLATES, draftMessage, mailto } from '../lib/messages';

/** Writes a draft. Opening or closing this never changes the candidate. */
export default function MessageDialog({ candidate, context, initial, onClose }) {
  const { notify } = useFeedback();
  const available = Object.keys(TEMPLATES).filter(t =>
    (t !== 'invite' || context.inviteUrl) && (t !== 'reminder' || context.slot));
  const [template, setTemplate] = useState(available.includes(initial) ? initial : available[0]);
  const [draft, setDraft] = useState(() => draftMessage(template, context));

  async function copy(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} copied`);
    } catch {
      notify('Copying is blocked in this browser. Select the text and copy it.', 'bad');
    }
  }

  return (
    <Dialog wide title={`Message ${candidate.name}`} subtitle={candidate.email} onClose={onClose} footer={<>
      {context.inviteUrl && <Button className="mr-auto" onClick={() => copy(context.inviteUrl, 'Link')}>Copy link only</Button>}
      <Button onClick={() => copy(draft.body, 'Message')}><Copy size={16} aria-hidden /> Copy message</Button>
      <a className={buttonClass('primary')} href={mailto(candidate.email, draft)}><Mail size={16} aria-hidden /> Open in email app</a>
    </>}>
      <div className="space-y-4">
        {context.inviteUrl && <p className="text-sm text-muted">This link is shown once. Copy or send it before closing. You can always create a new one.</p>}
        <Field label="Template">
          {p => (
            <select {...p} value={template} onChange={e => { setTemplate(e.target.value); setDraft(draftMessage(e.target.value, context)); }}>
              {available.map(t => <option key={t} value={t}>{TEMPLATES[t]}</option>)}
            </select>
          )}
        </Field>
        <Field label="Subject">{p => <input {...p} value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} />}</Field>
        <Field label="Message">{p => <textarea {...p} rows={13} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} />}</Field>
      </div>
    </Dialog>
  );
}
