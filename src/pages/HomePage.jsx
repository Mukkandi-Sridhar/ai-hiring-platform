import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { usePageTitle, useSite } from '../components/SiteLayout';
import { Empty } from '../components/ui';
import { plural } from '../lib/format';

const STEPS = [
  ['Apply in a few minutes', 'Your details, your resume, done. The resume is read in your browser and the file is never uploaded.'],
  ['A person reviews it', 'AI helps sort the evidence in your resume. It cannot reject you; people make every decision.'],
  ['Choose your interview time', 'If we would like to talk, you get a private link to pick a time that suits you.'],
];

export default function HomePage() {
  const { companyName, tagline, jobs } = useSite();
  usePageTitle(`Careers at ${companyName}`);
  return (
    <div className="mx-auto max-w-5xl px-5">
      <section className="py-14 sm:py-24">
        <h1 className="max-w-3xl text-[clamp(2.4rem,7vw,4.5rem)] leading-[1.02] tracking-[-.035em]">{tagline}</h1>
        <p className="mt-6 text-lg text-muted">{companyName} is hiring for {plural(jobs.length, 'role')}.</p>
      </section>

      <section aria-label="Open roles">
        {jobs.length === 0 ? (
          <Empty title="No open roles right now">New roles appear here as soon as they open.</Empty>
        ) : (
          <ul className="border-t">
            {jobs.map(job => (
              <li key={job.id} className="border-b">
                <Link to={`/jobs/${job.slug}`} className="group grid gap-x-8 gap-y-2 py-7 sm:grid-cols-[1fr_1.3fr_auto] sm:items-center">
                  <div>
                    <h2 className="text-2xl transition-colors group-hover:text-accent">{job.title}</h2>
                    <p className="mt-1 text-sm text-muted">{job.type}, {job.location}</p>
                  </div>
                  <p className="text-muted">{job.description}</p>
                  <ArrowRight className="hidden text-muted transition group-hover:translate-x-1 group-hover:text-accent sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-20">
        <h2 className="text-2xl">How it works</h2>
        <ol className="mt-6 grid gap-8 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title}>
              <span className="grid size-7 place-items-center rounded-full bg-accent-soft text-sm font-semibold text-accent-strong">{i + 1}</span>
              <h3 className="mt-3 text-base">{title}</h3>
              <p className="mt-1 text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
