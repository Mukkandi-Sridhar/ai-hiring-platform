import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { Button, Empty } from './ui';

const SiteContext = createContext(null);
export const useSite = () => useContext(SiteContext);

export const Mark = ({ size = 28 }) => <img src="/favicon.svg" width={size} height={size} alt="" />;

export function usePageTitle(title) {
  useEffect(() => { document.title = title; }, [title]);
}

const Skeleton = () => (
  <div className="mx-auto max-w-5xl px-5 py-20" role="status" aria-label="Loading">
    <div className="skeleton h-12 max-w-md" />
    <div className="skeleton mt-4 h-5 max-w-sm" />
    <div className="mt-14 space-y-3">{[1, 2, 3].map(n => <div key={n} className="skeleton h-24" />)}</div>
  </div>
);

export default function SiteLayout() {
  const [site, setSite] = useState(null);
  const [error, setError] = useState('');
  const { pathname } = useLocation();

  const load = useCallback(() => {
    api('GET', '/site').then(setSite, e => setError(e.message));
  }, []);
  useEffect(load, [load]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <SiteContext.Provider value={site}>
      <div className="flex min-h-dvh flex-col">
        <header className="mx-auto flex h-18 w-full max-w-5xl items-center justify-between px-5">
          <Link to="/" className="flex min-h-10 items-center gap-2.5 font-semibold"><Mark />{site?.companyName ?? 'Careers'}</Link>
          <Link to="/" className="flex min-h-10 items-center text-sm text-muted hover:text-ink">Open roles</Link>
        </header>
        <main className="flex-1">
          {site ? <Outlet /> : error ? (
            <div className="mx-auto max-w-5xl px-5 py-16">
              <Empty title="This page did not load" action={<Button onClick={load}>Try again</Button>}>{error}</Empty>
            </div>
          ) : <Skeleton />}
        </main>
        <footer className="mt-20 border-t">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-6 text-sm text-muted">
            <p>{site?.companyName}</p>
            {site?.contactEmail && <a href={`mailto:${site.contactEmail}`} className="underline underline-offset-4 hover:text-ink">{site.contactEmail}</a>}
          </div>
        </footer>
      </div>
    </SiteContext.Provider>
  );
}
