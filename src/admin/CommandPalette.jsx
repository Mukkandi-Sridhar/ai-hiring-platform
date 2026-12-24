import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User } from 'lucide-react';
import { Dialog } from '../components/ui';
import { useWorkspace } from './workspace';

export default function CommandPalette({ pages, onClose }) {
  const { applications, jobsById, openCandidate } = useWorkspace();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef(null);
  const input = useRef(null);
  useEffect(() => input.current.focus(), []); // opening a dialog moves focus to its close button

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = text => words.every(w => text.toLowerCase().includes(w));
  const results = [
    ...pages.filter(([, label]) => matches(label)).map(([to, label, Icon]) => ({ key: to, label, note: 'Page', Icon, run: () => navigate(to) })),
    ...(words.length ? applications.filter(a => matches(`${a.name} ${a.email} ${jobsById[a.jobId]?.title}`)) : applications)
      .slice(0, 8).map(a => ({ key: a.id, label: a.name, note: jobsById[a.jobId]?.title, Icon: User, run: () => openCandidate(a.id) })),
  ];
  const choose = result => { onClose(); result?.run(); };

  useEffect(() => { list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [active]);

  function onKeyDown(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length) {
      event.preventDefault();
      setActive((active + step + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[active]);
    }
  }

  return (
    <Dialog title="Search" onClose={onClose}>
      <input ref={input} type="search" role="combobox" aria-label="Search candidates and pages" aria-expanded aria-controls="palette-results"
        aria-activedescendant={results[active] && `palette-${active}`} placeholder="Name, email or page" className="input"
        value={query} onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={onKeyDown} />
      <ul ref={list} id="palette-results" role="listbox" aria-label="Results" className="mt-3 max-h-80 overflow-y-auto">
        {results.map(({ key, label, note, Icon }, i) => (
          <li key={key} id={`palette-${i}`} role="option" aria-selected={i === active} onMouseMove={() => setActive(i)} onClick={() => choose(results[i])}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 aria-selected:bg-sunken">
            <Icon size={16} className="shrink-0 text-muted" aria-hidden /><span className="truncate">{label}</span>
            <span className="ml-auto shrink-0 text-[13px] text-muted">{note}</span>
          </li>
        ))}
      </ul>
      {!results.length && <p className="py-8 text-center text-muted">No matches.</p>}
    </Dialog>
  );
}
