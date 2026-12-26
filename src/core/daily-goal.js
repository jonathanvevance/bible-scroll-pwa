// The verses read today, for the daily goal. No DOM or storage, so tests can import it.
// A tally is `{ day, read }`: the reading day as "2026-12-24", and how much of each verse was read
// on it, from 0 to 1. Older versions kept `{ day, keys }`, every verse in it read in full.

/** The local calendar day of `ms`, as "2026-12-24". */
export function dayOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Reading late at night still belongs to the day before.
const DAY_STARTS_AT_HOUR = 3;

/** The reading day of `ms`: its calendar day, except before 3 AM, which belongs to the day before. */
export function readingDayOf(ms) {
  const d = new Date(ms);
  d.setHours(d.getHours() - DAY_STARTS_AT_HOUR);
  return dayOf(d.getTime());
}

/** When the next reading day starts after `now`. */
export function nextDayStart(now) {
  const d = new Date(now);
  d.setHours(DAY_STARTS_AT_HOUR, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/** Seconds in view for a verse to count in full: about half its reading time, from 2 to 6. */
export function secondsFor(text) {
  return Math.min(6, Math.max(2, text.length / 40));
}

const isShare = (s) => typeof s === 'number' && s > 0 && s <= 1;

function sharesFor(tally, day) {
  if (tally?.day !== day) return {};
  if (tally.read && typeof tally.read === 'object') {
    return Object.fromEntries(Object.entries(tally.read).filter(([, s]) => isShare(s)));
  }
  if (Array.isArray(tally.keys)) return Object.fromEntries(tally.keys.map((k) => [k, 1]));
  return {};
}

/** How much of verse `key` `tally` holds as read on the reading day of `now`, from 0 to 1. */
export function shareRead(tally, key, now) {
  return sharesFor(tally, readingDayOf(now))[key] ?? 0;
}

/** `tally` with `share` of verse `key` read on the reading day of `now`. What was read is never taken back. */
export function withShareRead(tally, key, share, now) {
  const day = readingDayOf(now);
  const read = sharesFor(tally, day);
  const kept = Math.min(1, Math.max(read[key] ?? 0, Math.round(share * 1e4) / 1e4));
  return { day, read: kept > 0 ? { ...read, [key]: kept } : read };
}

/** How many verses `tally` holds for the reading day of `now`, counting parts of verses. */
export function versesReadToday(tally, now) {
  return Object.values(sharesFor(tally, readingDayOf(now))).reduce((sum, s) => sum + s, 0);
}

// Parts of verses add up with rounding error, so a total this close to a whole number is that number.
const CLOSE = 1e-6;

/** The whole verses in `total`. */
export function wholeVerses(total) {
  return Math.floor(total + CLOSE);
}

/** Whether `total` verses meets `goal`. */
export function goalMet(total, goal) {
  return total + CLOSE >= goal;
}

// The days the goal was met: a sorted list of local days ("2026-12-24").

const daysFrom = (days) => (Array.isArray(days) ? days : []);

/** `days` with `day` in it when `met` is true, and without it when not. */
export function withDayMet(days, day, met) {
  const others = daysFrom(days).filter((d) => d !== day);
  return met ? [...others, day].sort() : others;
}

/** Every day in either list, once, in order. */
export function mergedDays(a, b) {
  return [...new Set([...daysFrom(a), ...daysFrom(b)])].sort();
}

/** The month of `now` as calendar cells, weeks starting on Sunday: null for each blank before the 1st. */
export function monthCells(now) {
  const date = new Date(now);
  const year = date.getFullYear();
  const month = date.getMonth();
  const blanks = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  return [
    ...Array(blanks).fill(null),
    ...Array.from({ length }, (_, i) => ({ date: i + 1, day: dayOf(new Date(year, month, i + 1).getTime()) })),
  ];
}

export const DEFAULT_GOAL = 20;
export const GOAL_STEP = 5;
export const MIN_GOAL = 5;
export const MAX_GOAL = 100;

/** The daily goal stored as `stored`: the default when nothing usable is stored. */
export function goalFrom(stored) {
  return Number.isInteger(stored) && stored >= MIN_GOAL && stored <= MAX_GOAL ? stored : DEFAULT_GOAL;
}

/** The goal one step up (`direction` 1) or down (-1), kept within MIN_GOAL and MAX_GOAL. */
export function steppedGoal(goal, direction) {
  return Math.min(MAX_GOAL, Math.max(MIN_GOAL, goal + direction * GOAL_STEP));
}
