const formatter = options => {
  const format = new Intl.DateTimeFormat(undefined, options);
  return value => format.format(new Date(value));
};

export const formatDay = formatter({ weekday: 'long', month: 'long', day: 'numeric' });
export const formatShortDay = formatter({ weekday: 'short', month: 'short', day: 'numeric' });
export const formatDate = formatter({ month: 'short', day: 'numeric', year: 'numeric' });
export const formatDateTime = formatter({ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const formatTime = formatter({ hour: 'numeric', minute: '2-digit' });

export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone.replaceAll('_', ' ');

/** "YYYY-MM-DD" in the viewer's own timezone. */
export function dayKey(value) {
  const d = new Date(value);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

/** "HH:MM" in the viewer's own timezone. */
export function timeKey(value) {
  const d = new Date(value);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
