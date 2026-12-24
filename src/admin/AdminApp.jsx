import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { Briefcase, CalendarDays, ChartNoAxesColumn, LogOut, Search, Settings, Users } from 'lucide-react';
import { Mark, usePageTitle } from '../components/SiteLayout';
import { Button, Empty, Field, IconButton, Notice, buttonClass } from '../components/ui';
import { api } from '../lib/api';
import CandidateDrawer from './CandidateDrawer';
import CandidatesPage from './CandidatesPage';
import CommandPalette from './CommandPalette';
import InsightsPage from './InsightsPage';
import JobsPage from './JobsPage';
import SchedulePage from './SchedulePage';
import SettingsPage from './SettingsPage';
import { WorkspaceContext, useWorkspaceData } from './workspace';

const NAV = [
  ['/admin', 'Candidates', Users],
  ['/admin/schedule', 'Schedule', CalendarDays],
  ['/admin/jobs', 'Jobs', Briefcase],
  ['/admin/insights', 'Insights', ChartNoAxesColumn],
  ['/admin/settings', 'Settings', Settings],
];

function SignIn({ onSignedIn }) {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  usePageTitle('Sign in');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onSignedIn(await api('POST', '/login', form));
    } catch (e) {
      setError(e.status === 422 ? 'Enter your email and password.' : e.message);
      setBusy(false);
    }
  }
  const bind = key => ({ value: form[key], onChange: e => setForm({ ...form, [key]: e.target.value }) });

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-12">
      <Mark size={36} />
      <h1 className="mt-6 text-3xl">Sign in</h1>
      <p className="mt-1.5 text-muted">For the hiring team.</p>
      <form onSubmit={submit} noValidate className="mt-7 space-y-4">
        <Field label="Email">{p => <input {...p} {...bind('email')} type="email" autoComplete="username" autoFocus />}</Field>
        <Field label="Password">{p => <input {...p} {...bind('password')} type="password" autoComplete="current-password" />}</Field>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" variant="primary" size="lg" busy={busy} className="w-full">Sign in</Button>
      </form>
      <Link to="/" className="mt-6 text-sm text-muted underline underline-offset-4 hover:text-ink">Looking for a job? See open roles</Link>
    </main>
  );
}

function Workspace({ admin, onSignedOut }) {
  const workspace = useWorkspaceData(onSignedOut);
  const { data, error, refresh } = workspace;
  const [params, setParams] = useSearchParams();
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();
  usePageTitle(data ? `Hiring at ${data.settings.companyName}` : 'Hiring');

  useEffect(() => {
    const onKey = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearching(open => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function signOut() {
    await api('POST', '/logout').catch(() => {});
    onSignedOut();
    navigate('/admin');
  }

  const value = useMemo(() => ({
    ...workspace, ...data, admin,
    jobsById: Object.fromEntries((data?.jobs ?? []).map(j => [j.id, j])),
    openCandidate: id => setParams(p => { p.set('candidate', id); return p; }),
  }), [workspace, data, admin, setParams]);

  const openId = params.get('candidate');
  const candidate = data?.applications.find(a => a.id === openId);
  const closeCandidate = useCallback(() => setParams(p => { p.delete('candidate'); return p; }, { replace: true }), [setParams]);

  return (
    <WorkspaceContext.Provider value={value}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_1fr]">
        <aside className="flex items-center gap-2 border-b px-4 py-3 lg:sticky lg:top-0 lg:h-dvh lg:flex-col lg:items-stretch lg:border-r lg:border-b-0 lg:px-3 lg:py-5">
          <Link to="/admin" className="flex min-w-0 flex-1 items-center gap-2.5 font-semibold lg:flex-none lg:px-2">
            <Mark size={26} /><span className="truncate">{data?.settings.companyName ?? 'Hiring'}</span>
          </Link>
          <button type="button" onClick={() => setSearching(true)} disabled={!data}
            className="flex min-h-9 items-center gap-2 rounded-lg border bg-surface px-3 text-sm text-muted transition-colors hover:text-ink lg:mt-5">
            <Search size={15} aria-hidden /> Search <kbd className="ml-auto hidden font-sans text-xs lg:block">⌘K</kbd>
          </button>
          <nav aria-label="Workspace" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t bg-surface pb-[env(safe-area-inset-bottom)] lg:static lg:mt-3 lg:flex lg:flex-col lg:gap-0.5 lg:border-0 lg:bg-transparent">
            {NAV.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors lg:min-h-9 lg:flex-row lg:justify-start lg:gap-2.5 lg:rounded-lg lg:px-2.5 lg:text-sm ${isActive ? 'text-accent lg:bg-accent-soft lg:text-accent-strong' : 'text-muted hover:text-ink lg:hover:bg-sunken'}`}>
                <Icon size={18} aria-hidden />{label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-1 lg:mt-auto lg:px-2">
            <span className="hidden min-w-0 flex-1 truncate text-sm text-muted lg:block" title={admin.email}>{admin.name}</span>
            <IconButton label="Sign out" onClick={signOut}><LogOut size={17} /></IconButton>
          </div>
        </aside>
        <main className="min-w-0 px-4 pt-6 pb-24 sm:px-8 lg:py-9">
          {error && data && <div className="mb-5"><Notice tone="warn">{error} Showing the last loaded data.</Notice></div>}
          {data ? (
            <Routes>
              <Route index element={<CandidatesPage />} />
              <Route path="schedule" element={<SchedulePage />} />
              <Route path="jobs" element={<JobsPage />} />
              <Route path="insights" element={<InsightsPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={
                <Empty title="Page not found" action={<Link to="/admin" className={buttonClass('primary')}>Go to candidates</Link>}>
                  The link may be old or mistyped.
                </Empty>} />
            </Routes>
          ) : error ? (
            <Empty title="The workspace did not load" action={<Button onClick={refresh}>Try again</Button>}>{error}</Empty>
          ) : (
            <div className="space-y-3" role="status" aria-label="Loading">
              <div className="skeleton h-9 w-52" />
              {[1, 2, 3, 4, 5].map(n => <div key={n} className="skeleton h-14" />)}
            </div>
          )}
        </main>
      </div>
      {candidate && <CandidateDrawer key={candidate.id} candidate={candidate} onClose={closeCandidate} />}
      {searching && data && <CommandPalette pages={NAV} onClose={() => setSearching(false)} />}
    </WorkspaceContext.Provider>
  );
}

export default function AdminApp() {
  const [admin, setAdmin] = useState(undefined); // undefined: still checking
  const [error, setError] = useState('');
  const check = useCallback(() => {
    api('GET', '/admin/me').then(me => { setAdmin(me); setError(''); }, e => (e.status === 401 ? setAdmin(null) : setError(e.message)));
  }, []);
  useEffect(check, [check]);
  const signedOut = useCallback(() => setAdmin(null), []);

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-5 py-24">
        <Empty title="The workspace did not load" action={<Button onClick={check}>Try again</Button>}>{error}</Empty>
      </div>
    );
  }
  if (admin === undefined) return null;
  return admin ? <Workspace admin={admin} onSignedOut={signedOut} /> : <SignIn onSignedIn={setAdmin} />;
}
