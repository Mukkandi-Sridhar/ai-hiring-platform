function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Quotes every cell, and stops spreadsheets from running a cell as a formula. */
export function toCsv(rows) {
  const cell = value => {
    const text = String(value ?? '');
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return rows.map(row => row.map(cell).join(',')).join('\r\n');
}

export const downloadCsv = (name, rows) => download(name, 'text/csv;charset=utf-8', `\uFEFF${toCsv(rows)}`);

// Calendar files carry UTC times, so every calendar app shows the right local hour.
const utc = value => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapeIcs = text => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

export function toIcs({ id, startsAt, endsAt, title, meetingUrl }) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hiring//Interviews//EN', 'BEGIN:VEVENT',
    `UID:${id}@hiring`, `DTSTAMP:${utc(Date.now())}`, `DTSTART:${utc(startsAt)}`, `DTEND:${utc(endsAt)}`,
    `SUMMARY:${escapeIcs(title)}`, `LOCATION:${escapeIcs(meetingUrl)}`, 'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

export const downloadIcs = event => download('interview.ics', 'text/calendar;charset=utf-8', toIcs(event));

export const googleCalendarUrl = ({ startsAt, endsAt, title, meetingUrl }) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: title, dates: `${utc(startsAt)}/${utc(endsAt)}`, location: meetingUrl,
  })}`;
