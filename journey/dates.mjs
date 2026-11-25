// Dates as the journey writes and counts them, in the phone's own time zone. The time always comes in: nothing here
// reads the clock.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const real = (time) => typeof time === 'number' && Number.isFinite(time);
const written = (day, month, year) => day + ' ' + MONTHS[month] + ' ' + year;

// '25 November 2026'; '' when it is not a time.
export function longDate(time) {
  if (!real(time)) return '';
  const d = new Date(time);
  return written(d.getDate(), d.getMonth(), d.getFullYear());
}

// The same day three months on. A day that month does not have becomes its last one: 30 November gives 28 February.
export function inThreeMonths(now) {
  if (!real(now)) return '';
  const d = new Date(now);
  const first = new Date(d.getFullYear(), d.getMonth() + 3, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return written(Math.min(d.getDate(), last), first.getMonth(), first.getFullYear());
}

// The same time of day, that many days on.
export function daysOn(now, days) {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

// ---------- days, weeks and months, as the Roadmap counts them: always the phone's own day ----------
const two = (n) => String(n).padStart(2, '0');
// '2026-11-25'; '' when it is not a time.
export function dayKey(time) {
  if (!real(time)) return '';
  const d = new Date(time);
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
}
export const monthKey = (time) => dayKey(time).slice(0, 7);
// 'November' for '2026-11'; '' when it is not a month.
export function monthName(key) {
  const found = /^\d{4}-(\d{2})$/.exec(String(key));
  return found && MONTHS[Number(found[1]) - 1] ? MONTHS[Number(found[1]) - 1] : '';
}
// Monday, 00:00, of the week this time is in.
export function weekStart(time) {
  const d = new Date(time);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
// Whole days from a day ('2026-11-18') to now. Never below 0: a day still to come (the clock was set back) is today.
export function daysBetween(fromDay, now) {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fromDay));
  if (!found || !real(now)) return 0;
  const from = new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3])).getTime();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((today.getTime() - from) / 86400000));
}
// '18 November 2026' for the day '2026-11-18'; '' when it is not a day.
export function longDay(day) {
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day));
  return found && MONTHS[Number(found[2]) - 1] ? written(Number(found[3]), Number(found[2]) - 1, Number(found[1])) : '';
}
