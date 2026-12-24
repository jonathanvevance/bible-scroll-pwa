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
