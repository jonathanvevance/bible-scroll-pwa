// The verses read today, for the daily goal. No DOM or storage, so tests can import it.
// A tally is `{ day, keys }`: the local day as "2026-12-24", and the verses read on it.

/** The local calendar day of `ms`, as "2026-12-24". */
export function dayOf(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const keysFor = (tally, day) => (tally?.day === day && Array.isArray(tally.keys) ? tally.keys : []);

/** `tally` with verse `key` read on the day of `now`. A verse counts once a day; a new day starts empty. */
export function withVerseRead(tally, key, now) {
  const day = dayOf(now);
  const keys = keysFor(tally, day);
  return { day, keys: keys.includes(key) ? keys : [...keys, key] };
}

/** How many verses `tally` holds for the day of `now`. */
export function versesReadToday(tally, now) {
  return keysFor(tally, dayOf(now)).length;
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
