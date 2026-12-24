import {
  dayOf, goalFrom, mergedDays, monthCells, steppedGoal, versesReadToday, withDayMet, withVerseRead,
} from '../src/core/daily-goal.js';
import { test, eq } from './runner.js';

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test('dayOf is the local calendar day', () => {
  eq(dayOf(at(2026, 12, 24, 0, 1)), '2026-12-24', 'just after midnight');
  eq(dayOf(at(2026, 12, 24, 23, 59)), '2026-12-24', 'just before midnight');
  eq(dayOf(at(2027, 1, 5)), '2027-01-05', 'padded');
});

test('each verse counts once a day', () => {
  const noon = at(2026, 12, 24);
  let tally = withVerseRead({ day: '', keys: [] }, 1_001_001, noon);
  tally = withVerseRead(tally, 1_001_002, noon);
  tally = withVerseRead(tally, 1_001_001, noon + 60_000);
  eq(tally, { day: '2026-12-24', keys: [1_001_001, 1_001_002] }, 'tally');
  eq(versesReadToday(tally, noon), 2, 'count');
});

test('a new day starts from none', () => {
  const tally = withVerseRead({ day: '', keys: [] }, 1_001_001, at(2026, 12, 24, 23, 59));
  eq(versesReadToday(tally, at(2026, 12, 25, 0, 1)), 0, 'after midnight');
  eq(withVerseRead(tally, 1_001_001, at(2026, 12, 25, 0, 1)), { day: '2026-12-25', keys: [1_001_001] }, 'read again');
});

test('an unreadable tally counts as none', () => {
  const noon = at(2026, 12, 24);
  eq(versesReadToday({}, noon), 0, 'empty object');
  eq(versesReadToday({ day: '2026-12-24', keys: 'x' }, noon), 0, 'keys not a list');
  eq(withVerseRead(null, 1_001_001, noon), { day: '2026-12-24', keys: [1_001_001] }, 'nothing stored');
});

test('the goal is 20 until one is chosen, and steps by 5 from 5 to 100', () => {
  eq(goalFrom(0), 20, 'nothing stored');
  eq(goalFrom(35), 35, 'chosen');
  eq(goalFrom(Number.NaN), 20, 'unreadable');
  eq(goalFrom(500), 20, 'out of range');
  eq(steppedGoal(20, 1), 25, 'up');
  eq(steppedGoal(20, -1), 15, 'down');
  eq(steppedGoal(5, -1), 5, 'no lower than 5');
  eq(steppedGoal(100, 1), 100, 'no higher than 100');
});

test('a day goes into the record when the goal is met, and back out when not', () => {
  eq(withDayMet(['2026-12-20'], '2026-12-24', true), ['2026-12-20', '2026-12-24'], 'met');
  eq(withDayMet(['2026-12-24', '2026-12-20'], '2026-12-24', true), ['2026-12-20', '2026-12-24'], 'once, in order');
  eq(withDayMet(['2026-12-20', '2026-12-24'], '2026-12-24', false), ['2026-12-20'], 'goal raised past the count');
  eq(withDayMet('junk', '2026-12-24', true), ['2026-12-24'], 'an unreadable record starts over');
});

test('restoring merges the two records', () => {
  eq(mergedDays(['2026-12-24', '2026-12-01'], ['2026-12-01', '2026-11-30']), ['2026-11-30', '2026-12-01', '2026-12-24'], 'merged');
  eq(mergedDays(undefined, ['2026-12-01']), ['2026-12-01'], 'nothing kept yet');
});

test('the month as calendar cells, weeks starting on Sunday', () => {
  const cells = monthCells(at(2026, 12, 24));
  eq(cells.slice(0, 3), [null, null, { date: 1, day: '2026-12-01' }], 'December 2026 starts on a Tuesday');
  eq(cells.length, 2 + 31, 'every day');
  eq(cells.at(-1), { date: 31, day: '2026-12-31' }, 'last day');
  eq(monthCells(at(2026, 2, 1)).length, 28, 'February 2026 starts on a Sunday');
});
