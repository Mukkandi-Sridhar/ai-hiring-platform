import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, LoaderCircle, X } from 'lucide-react';

const cx = (...parts) => parts.filter(Boolean).join(' ');

const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:bg-accent-strong',
  secondary: 'border bg-surface hover:bg-sunken',
  quiet: 'text-muted hover:bg-sunken hover:text-ink',
  danger: 'text-bad hover:bg-bad-soft',
};

export function buttonClass(variant = 'secondary', size = 'md') {
  return cx(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-colors active:translate-y-px disabled:opacity-50',
    size === 'sm' ? 'min-h-8 px-2.5 text-[13px]' : size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-10 px-3.5 text-sm',
    VARIANTS[variant],
  );
}

export function Button({ variant, size, busy, className, children, disabled, type = 'button', ...props }) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={cx(buttonClass(variant, size), className)} {...props}>
      {busy && <LoaderCircle size={16} className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, variant = 'quiet', className, ...props }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx('inline-grid size-9 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-50', VARIANTS[variant], className)} {...props} />
  );
}

/** Label, hint and error wired to one control. `children` receives the props to spread on it. */
export function Field({ label, hint, error, optional, children }) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}{optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': note ? `${id}-note` : undefined, className: 'input' })}
      {note && <p id={`${id}-note`} className={cx('mt-1.5 text-[13px]', error ? 'text-bad' : 'text-muted')}>{note}</p>}
    </div>
  );
}

const TONES = {
  neutral: 'bg-sunken text-muted',
  accent: 'bg-accent-soft text-accent-strong',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
};
export const Badge = ({ tone = 'neutral', children }) => (
  <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[13px] font-medium', TONES[tone])}>{children}</span>
);

export const Notice = ({ tone = 'neutral', children }) => (
  <div role={tone === 'bad' ? 'alert' : undefined} className={cx('flex gap-2.5 rounded-lg px-3.5 py-3 text-sm', TONES[tone], tone === 'neutral' && 'text-ink')}>
    {tone !== 'neutral' && <CircleAlert size={17} className="mt-0.5 shrink-0" aria-hidden />}
    <div className="min-w-0">{children}</div>
  </div>
);

export const Empty = ({ title, children, action }) => (
  <div className="rounded-xl border border-dashed px-6 py-14 text-center">
    <h2 className="text-lg">{title}</h2>
    <p className="mx-auto mt-1.5 max-w-sm text-muted">{children}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

/** Native modal: focus trapping, Escape and screen-reader behaviour come from the browser. */
export function Dialog({ title, subtitle, onClose, drawer, wide, children, footer }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
      dialog.close();
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId}
      onCancel={event => {
        if (event.target !== ref.current) return; // closing a file picker inside also fires this
        event.preventDefault();
        onClose();
      }}
      onMouseDown={event => { if (event.target === ref.current) onClose(); }}
      className={cx('bg-surface p-0 shadow-pop', drawer
        ? 'drawer m-0 ml-auto h-dvh max-h-none w-full max-w-xl sm:border-l'
        : cx('m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] rounded-2xl', wide ? 'max-w-3xl' : 'max-w-lg'))}>
      <div className={cx('flex flex-col', drawer ? 'h-full' : 'max-h-[calc(100dvh-2rem)]')}>
        <header className="flex items-start justify-between gap-4 border-b px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-lg">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p>}
          </div>
          <IconButton label="Close" onClick={onClose} className="-mr-2"><X size={18} /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5 sm:px-6">{footer}</footer>}
      </div>
    </dialog>
  );
}

// ── Toasts and confirmation ──

const FeedbackContext = createContext(null);
export const useFeedback = () => useContext(FeedbackContext);

export function FeedbackProvider({ children }) {
  const [toast, setToast] = useState(null);
  const [question, setQuestion] = useState(null);

  const notify = useCallback((message, tone = 'accent') => setToast({ message, tone, key: Date.now() }), []);
  const confirm = useCallback(options => new Promise(resolve => setQuestion({ ...options, resolve })), []);
  const answer = value => { question.resolve(value); setQuestion(null); };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === 'bad' ? 8000 : 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // The popover keeps toasts above any open dialog.
  const layer = useRef(null);
  useEffect(() => {
    const element = layer.current;
    if (element?.matches(':popover-open')) element.hidePopover();
    if (toast) element?.showPopover();
  }, [toast]);

  const value = useMemo(() => ({ notify, confirm }), [notify, confirm]);
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {question && (
        <Dialog title={question.title} onClose={() => answer(false)} footer={<>
          <Button onClick={() => answer(false)}>Keep as is</Button>
          <Button variant="primary" onClick={() => answer(true)}>{question.action}</Button>
        </>}>
          <p className="text-muted">{question.message}</p>
        </Dialog>
      )}
      <div ref={layer} popover="manual" role="status" className="fixed inset-auto bottom-5 left-1/2 m-0 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 bg-transparent p-0">
        {toast && (
          <div key={toast.key} className="enter flex items-center gap-2.5 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-bg shadow-pop">
            {toast.tone === 'bad' ? <CircleAlert size={17} aria-hidden /> : <CircleCheck size={17} aria-hidden />}
            {toast.message}
          </div>
        )}
      </div>
    </FeedbackContext.Provider>
  );
}
