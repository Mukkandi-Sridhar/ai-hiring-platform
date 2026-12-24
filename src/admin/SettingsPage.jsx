import { useState } from 'react';
import { Badge, Button, Field } from '../components/ui';
import { PageHeader } from './parts';
import { useWorkspace } from './workspace';

export default function SettingsPage() {
  const { settings, aiEnabled, run } = useWorkspace();
  const [form, setForm] = useState(settings);
  const [busy, setBusy] = useState(false);
  const changed = Object.keys(form).some(key => String(form[key]) !== String(settings[key]));
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) });

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const saved = await run('PUT', '/admin/settings', { ...form, slotMinutes: Number(form.slotMinutes) }, 'Settings saved');
    if (saved) setForm(saved);
    setBusy(false);
  }

  return (
    <div className="max-w-2xl">
      <PageHeader title="Settings" />
      <form onSubmit={save} className="space-y-10">
        <section className="space-y-4">
          <h2 className="text-base">Careers page</h2>
          <Field label="Company name">{p => <input {...p} {...bind('companyName')} required maxLength={100} />}</Field>
          <Field label="Headline" hint="The large line at the top of the careers page.">{p => <input {...p} {...bind('tagline')} required maxLength={160} />}</Field>
          <Field label="Contact email" optional hint="Public. Candidates use it for questions and to ask for their details to be deleted.">{p => <input {...p} {...bind('contactEmail')} type="email" />}</Field>
        </section>
        <section className="space-y-4">
          <h2 className="text-base">Interview defaults</h2>
          <Field label="Interviewer" optional>{p => <input {...p} {...bind('interviewer')} maxLength={100} />}</Field>
          <Field label="Meeting link" optional>{p => <input {...p} {...bind('meetingUrl')} type="url" placeholder="https://" />}</Field>
          <Field label="Minutes per interview">{p => <input {...p} {...bind('slotMinutes')} type="number" min={10} max={240} required />}</Field>
        </section>
        <Button type="submit" variant="primary" busy={busy} disabled={!changed}>Save settings</Button>
      </form>
      <section className="mt-12 border-t pt-8">
        <h2 className="flex items-center gap-2 text-base">AI screening <Badge tone={aiEnabled ? 'accent' : 'neutral'}>{aiEnabled ? 'On' : 'Off'}</Badge></h2>
        <p className="mt-2 text-muted">
          {aiEnabled ? 'New applications are screened when they arrive.' : 'Add GROQ_API_KEY on the server to turn it on.'} Names and contact
          details are removed first, and the resume text is erased after a successful screening. AI never changes a candidate's stage.
        </p>
      </section>
    </div>
  );
}
