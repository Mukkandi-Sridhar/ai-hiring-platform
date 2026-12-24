const at = (day, time) => new Date(`${day}T${time}`); // no offset: the viewer's own timezone

/** Every slot between two dates, as UTC times. Past slots are left out. */
export function generateSlots({ from, to, start, end, minutes, gap, weekends }, now = Date.now()) {
  const times = [];
  if (!(minutes > 0) || !(gap >= 0) || !from || !to || !start || !end) return times;
  const day = at(from, '12:00'); // noon, so clock changes cannot skip a day
  const last = at(to, '12:00');
  for (let n = 0; day <= last && n < 92; n++, day.setDate(day.getDate() + 1)) {
    if (!weekends && [0, 6].includes(day.getDay())) continue;
    const date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(x => String(x).padStart(2, '0')).join('-');
    const close = +at(date, end);
    for (let t = +at(date, start); t + minutes * 60_000 <= close; t += (minutes + gap) * 60_000) {
      if (t > now) {
        times.push({ startsAt: new Date(t).toISOString(), endsAt: new Date(t + minutes * 60_000).toISOString() });
      }
    }
  }
  return times;
}
