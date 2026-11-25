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
