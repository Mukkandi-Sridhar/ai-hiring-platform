import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CircleCheck, FileCheck, FileUp, LoaderCircle } from 'lucide-react';
import { usePageTitle, useSite } from '../components/SiteLayout';
import { Button, Empty, Field, Notice, buttonClass } from '../components/ui';
import { api } from '../lib/api';
import { MAX_CHARS, MAX_FILE_MB, MIN_CHARS, readResume } from '../lib/resume';

function ResumeInput({ text, onText, error }) {
  const [mode, setMode] = useState('file');
  const [file, setFile] = useState({ status: 'empty' });
  const [dragging, setDragging] = useState(false);

  async function choose(chosen) {
    if (!chosen) return;
    onText('');
    setFile({ status: 'reading', name: chosen.name });
    try {
      onText(await readResume(chosen));
      setFile({ status: 'ready', name: chosen.name });
    } catch (e) {
      setFile({ status: 'failed', message: e.message });
    }
  }

  const problem = file.message || error;
  if (mode === 'text') {
    return (
      <div>
        <Field label="Resume text" error={error} hint={`${text.trim().length.toLocaleString()} characters. At least ${MIN_CHARS} needed.`}>
          {props => <textarea {...props} rows={9} maxLength={MAX_CHARS} value={text} onChange={e => onText(e.target.value)} />}
        </Field>
        <button type="button" className="mt-2 text-sm underline underline-offset-4" onClick={() => { onText(''); setFile({ status: 'empty' }); setMode('file'); }}>Use a file instead</button>
      </div>
    );
  }

  const Icon = { reading: LoaderCircle, ready: FileCheck }[file.status] ?? FileUp;
  return (
    <div>
      <p className="mb-1.5 text-sm font-medium" id="resume-label">Resume</p>
      <label
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0]); }}
        className={`flex cursor-pointer items-center gap-3.5 rounded-lg border border-dashed px-4 py-5 transition-colors focus-within:outline-2 focus-within:outline-accent hover:border-accent ${dragging || file.status === 'ready' ? 'border-accent bg-accent-soft' : problem ? 'border-bad' : ''}`}>
        <Icon size={22} className={`shrink-0 text-accent ${file.status === 'reading' ? 'animate-spin' : ''}`} aria-hidden />
        <span className="min-w-0" role="status">
          <span className="block truncate font-medium">
            {file.status === 'ready' ? file.name : file.status === 'reading' ? 'Reading your resume' : 'Choose a file or drop it here'}
          </span>
          <span className="block text-[13px] text-muted">
            {file.status === 'ready' ? 'Read on your device. Choose again to replace it.' : `PDF or Word (.docx), up to ${MAX_FILE_MB} MB`}
          </span>
        </span>
        <input type="file" className="sr-only" aria-labelledby="resume-label" aria-invalid={Boolean(problem)} accept=".pdf,.docx"
          onChange={e => { choose(e.target.files[0]); e.target.value = ''; }} />
      </label>
      {problem && <p role="alert" className="mt-1.5 text-[13px] text-bad">{problem}</p>}
      <button type="button" className="mt-2 text-sm underline underline-offset-4" onClick={() => { onText(''); setMode('text'); }}>Paste text instead</button>
    </div>
  );
}

const BLANK = { name: '', email: '', profileUrl: '', graduationYear: '', website: '', consent: false };

function validate(form, resumeText) {
  const errors = {};
  if (form.name.trim().length < 2) errors.name = 'Enter your full name.';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.email = 'Enter an email address like name@example.com.';
  if (form.profileUrl && !/^https?:\/\/\S+\.\S+/.test(form.profileUrl.trim())) errors.profileUrl = 'Enter a full link starting with https://';
  if (resumeText.trim().length < MIN_CHARS) errors.resumeText = 'Add your resume as a file or as text.';
  if (!form.consent) errors.consent = 'Please agree before sending.';
  return errors;
}

function ApplyForm({ job, onSent }) {
  const { companyName } = useSite();
  const [form, setForm] = useState(BLANK);
  const [resumeText, setResumeText] = useState('');
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const formRef = useRef(null);

  const bind = name => ({
    value: form[name],
    onChange: e => { setForm({ ...form, [name]: e.target.value }); setErrors({ ...errors, [name]: undefined }); },
  });
  const show = next => {
    setErrors(next);
    requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
  };

  async function submit(event) {
    event.preventDefault();
    const found = validate(form, resumeText);
    if (Object.keys(found).length) return show(found);
    setBusy(true);
    setProblem('');
    try {
      await api('POST', '/applications', { ...form, resumeText, jobId: job.id });
      onSent(form.email.trim());
    } catch (e) {
      setProblem(e.message);
      show(e.fields ?? {});
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-5 rounded-2xl border bg-surface p-5 sm:p-7">
      <h2 className="text-xl">Apply</h2>
      <Field label="Full name" error={errors.name}>{p => <input {...p} {...bind('name')} autoComplete="name" />}</Field>
      <Field label="Email" error={errors.email} hint="We only use this to reply about your application.">
        {p => <input {...p} {...bind('email')} type="email" autoComplete="email" />}
      </Field>
      <Field label="Portfolio, GitHub or LinkedIn" optional error={errors.profileUrl}>
        {p => <input {...p} {...bind('profileUrl')} type="url" placeholder="https://" />}
      </Field>
      <Field label="Graduation year" optional error={errors.graduationYear}>
        {p => <input {...p} {...bind('graduationYear')} inputMode="numeric" maxLength={4} />}
      </Field>
      <ResumeInput text={resumeText} error={errors.resumeText} onText={t => { setResumeText(t); setErrors(e => ({ ...e, resumeText: undefined })); }} />
      <div className="absolute -left-[9999px]" aria-hidden>
        <label>Website<input tabIndex={-1} autoComplete="off" {...bind('website')} /></label>
      </div>
      <div>
        <label className="flex gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4.5 shrink-0 accent-accent" checked={form.consent} aria-invalid={Boolean(errors.consent)}
            onChange={e => { setForm({ ...form, consent: e.target.checked }); setErrors({ ...errors, consent: undefined }); }} />
          <span className="text-muted">
            {companyName} may store my details and use AI to summarise my resume for a human reviewer. The resume text is erased
            once it has been summarised, or after 7 days. I can ask for my details to be deleted.
          </span>
        </label>
        {errors.consent && <p className="mt-1.5 text-[13px] text-bad">{errors.consent}</p>}
      </div>
      {problem && <Notice tone="bad">{problem}</Notice>}
      <Button type="submit" variant="primary" size="lg" busy={busy} className="w-full">{busy ? 'Sending' : 'Send application'}</Button>
    </form>
  );
}

export default function JobPage() {
  const { slug } = useParams();
  const { companyName, jobs } = useSite();
  const [sentTo, setSentTo] = useState('');
  const job = jobs.find(j => j.slug === slug);
  usePageTitle(job ? `${job.title} at ${companyName}` : `Careers at ${companyName}`);

  if (!job) {
    return (
      <div className="mx-auto max-w-5xl px-5 py-16">
        <Empty title="This role is closed" action={<Link to="/" className={buttonClass('primary')}>See open roles</Link>}>
          It may have been filled, or the link may be out of date.
        </Empty>
      </div>
    );
  }
  if (sentTo) {
    return (
      <div className="enter mx-auto max-w-lg px-5 py-20" role="status">
        <CircleCheck size={36} className="text-accent" aria-hidden />
        <h1 className="mt-5 text-3xl">Your application is in</h1>
        <p className="mt-3 text-lg text-muted">
          Thanks for applying for {job.title}. A person will review it, and we will reply to <span className="font-medium text-ink">{sentTo}</span>.
        </p>
        <Link to="/" className={`${buttonClass('secondary')} mt-8`}>See other roles</Link>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-10 px-5 pt-6 lg:grid-cols-[1fr_27rem]">
      <div className="lg:sticky lg:top-10 lg:self-start">
        <Link to="/" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft size={16} aria-hidden /> All roles</Link>
        <h1 className="mt-4 text-4xl tracking-[-.03em] sm:text-5xl">{job.title}</h1>
        <p className="mt-3 text-muted">{job.type}, {job.location}</p>
        <p className="mt-8 max-w-prose whitespace-pre-line text-lg">{job.description}</p>
        {job.skills.length > 0 && <>
          <h2 className="mt-8 text-base">What you will work with</h2>
          <p className="mt-1 text-muted">{job.skills.join(', ')}</p>
        </>}
      </div>
      <ApplyForm job={job} onSent={email => { setSentTo(email); window.scrollTo(0, 0); }} />
    </div>
  );
}
