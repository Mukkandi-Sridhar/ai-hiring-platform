import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFeedback } from '../components/ui';
import { api } from '../lib/api';

export const WorkspaceContext = createContext(null);
export const useWorkspace = () => useContext(WorkspaceContext);

export const STATUSES = {
  new: { label: 'New', tone: 'neutral' },
  reviewing: { label: 'Reviewing', tone: 'warn' },
  shortlisted: { label: 'Shortlisted', tone: 'accent' },
  hired: { label: 'Hired', tone: 'accent' },
  rejected: { label: 'Rejected', tone: 'bad' },
};
export const LEVELS = ['None', 'Mentioned', 'Some', 'Solid', 'Strong'];

const POLL_MS = 30_000;

/**
 * One copy of the workspace, refreshed while the tab is visible.
 * Candidate edits show at once; if the server refuses one, the real state comes back.
 */
export function useWorkspaceData(onSignedOut) {
  const { notify } = useFeedback();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const pending = useRef(0); // writes in flight
  const version = useRef(0); // bumped by every write, so a stale read is never shown over it

  const request = useCallback(async (...args) => {
    try {
      return await api(...args);
    } catch (e) {
      if (e.status === 401) onSignedOut();
      throw e;
    }
  }, [onSignedOut]);

  const refresh = useCallback(async () => {
    const started = ++version.current;
    try {
      const next = await request('GET', '/admin/workspace');
      if (started === version.current && !pending.current) setData({ ...next, now: Date.now() });
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [request]);

  useEffect(() => {
    const tick = () => { if (!document.hidden) refresh(); };
    tick();
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh]);

  /** Runs a write, then reloads. Resolves to the result, or null after showing the error. */
  const run = useCallback(async (method, path, body, success) => {
    pending.current++;
    version.current++;
    try {
      const result = await request(method, path, body);
      if (success) notify(typeof success === 'function' ? success(result) : success);
      return result;
    } catch (e) {
      notify(e.message, 'bad');
      return null;
    } finally {
      pending.current--;
      if (!pending.current) await refresh();
    }
  }, [notify, refresh, request]);

  const updateCandidates = useCallback(async (ids, patch) => {
    const wanted = new Set(ids);
    setData(d => ({ ...d, applications: d.applications.map(a => (wanted.has(a.id) ? { ...a, ...patch } : a)) }));
    const queue = [...ids];
    let saved = 0;
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        if (await run('PATCH', `/admin/applications/${id}`, patch)) saved++;
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    return saved;
  }, [run]);

  return useMemo(
    () => ({ data, error, refresh, request, run, updateCandidates }),
    [data, error, refresh, request, run, updateCandidates],
  );
}

/** Asks first when a status change would also cancel an interview or end a booking link. */
export function useStatusChange() {
  const { updateCandidates, slots } = useWorkspace();
  const { confirm, notify } = useFeedback();
  return useCallback(async (candidates, status) => {
    const moving = candidates.filter(c => c.status !== status);
    if (!moving.length) return;
    const losing = status === 'shortlisted' ? [] : moving.filter(c =>
      c.inviteExpiresAt || slots.some(s => s.applicationId === c.id && new Date(s.startsAt) > Date.now()));
    if (losing.length && !(await confirm({
      title: `Move to ${STATUSES[status].label}?`, action: 'Move and end access',
      message: `${losing.length === 1 ? `${losing[0].name} has` : `${losing.length} candidates have`} a booking link or an upcoming interview. Moving them ends the link and frees the time. They are not told automatically.`,
    }))) return;
    const saved = await updateCandidates(moving.map(c => c.id), { status });
    if (saved === moving.length) notify(`${saved === 1 ? moving[0].name : `${saved} candidates`} moved to ${STATUSES[status].label}`);
  }, [confirm, notify, slots, updateCandidates]);
}
