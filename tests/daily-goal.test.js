import {
  dayOf, goalFrom, goalMet, mergedDays, monthCells, nextDayStart, readingDayOf, secondsFor, shareRead, steppedGoal,
  versesReadToday, wholeVerses, withDayMet, withShareRead,
} from '../src/core/daily-goal.js';
import { test, eq, ok } from './runner.js';

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

test('dayOf is the local calendar day', () => {
  eq(dayOf(at(2026, 12, 24, 0, 1)), '2026-12-24', 'just after midnight');
  eq(dayOf(at(2026, 12, 24, 23, 59)), '2026-12-24', 'just before midnight');
  eq(dayOf(at(2027, 1, 5)), '2027-01-05', 'padded');
});

test('the reading day ends at 3 AM, not midnight', () => {
  eq(readingDayOf(at(2026, 12, 25, 0, 30)), '2026-12-24', 'half past midnight is still the day before');
  eq(readingDayOf(at(2026, 12, 25, 2, 59)), '2026-12-24', 'just before 3');
  eq(readingDayOf(at(2026, 12, 25, 3, 0)), '2026-12-25', 'from 3');
  eq(readingDayOf(at(2027, 1, 1, 1)), '2026-12-31', 'across a year');
  eq(nextDayStart(at(2026, 12, 25, 1)), at(2026, 12, 25, 3), 'later the same night');
  eq(nextDayStart(at(2026, 12, 25, 3)), at(2026, 12, 26, 3), 'at 3, the next night');
  eq(nextDayStart(at(2026, 12, 25, 22)), at(2026, 12, 26, 3), 'in the evening');
});

test('a verse takes about half its reading time to count, from 2 to 6 seconds', () => {
  eq(secondsFor('Jesus wept.'), 2, 'short verses take 2');
  eq(secondsFor('x'.repeat(120)), 3, 'a usual verse');
  eq(secondsFor('x'.repeat(500)), 6, 'long verses no more than 6');
});

test('parts of verses add up, and what was read is never taken back', () => {
  const noon = at(2026, 12, 24);
  let tally = withShareRead({ day: '', read: {} }, 1_001_001, 0.25, noon);
  tally = withShareRead(tally, 1_001_002, 1, noon);
  tally = withShareRead(tally, 1_001_001, 0.75, noon + 60_000);
  eq(tally, { day: '2026-12-24', read: { 1001001: 0.75, 1001002: 1 } }, 'tally');
  eq(versesReadToday(tally, noon), 1.75, 'count');
  eq(shareRead(tally, 1_001_001, noon), 0.75, 'a part of a verse');
  eq(shareRead(withShareRead(tally, 1_001_001, 0.5, noon), 1_001_001, noon), 0.75, 'never less');
  eq(shareRead(withShareRead(tally, 1_001_001, 1.5, noon), 1_001_001, noon), 1, 'never more than the whole verse');
  eq(shareRead(tally, 1_001_003, noon), 0, 'unread');
});

test('whole verses and the goal allow for rounding in parts of verses', () => {
  eq(wholeVerses(0.1 + 0.2 + 0.7), 1, 'adds up to one');
  eq(wholeVerses(19.6), 19, 'a part does not count as a whole verse');
  ok(goalMet(19.9999999, 20), 'met at the goal');
  ok(!goalMet(19.9, 20), 'not met short of it');
});

test('a new reading day starts from none', () => {
  const tally = withShareRead({ day: '', read: {} }, 1_001_001, 1, at(2026, 12, 25, 2, 59));
  eq(versesReadToday(tally, at(2026, 12, 25, 1)), 1, 'reading after midnight still counts for the night before');
  eq(versesReadToday(tally, at(2026, 12, 25, 3, 1)), 0, 'after 3 AM');
  eq(withShareRead(tally, 1_001_001, 1, at(2026, 12, 25, 3, 1)), { day: '2026-12-25', read: { 1001001: 1 } }, 'read again');
});

test('a tally from before parts of verses counts every verse in it in full', () => {
  const noon = at(2026, 12, 24);
  const old = { day: '2026-12-24', keys: [1_001_001, 1_001_002] };
  eq(versesReadToday(old, noon), 2, 'count');
  eq(withShareRead(old, 1_001_003, 0.5, noon), { day: '2026-12-24', read: { 1001001: 1, 1001002: 1, 1001003: 0.5 } }, 'carried on');
});

test('an unreadable tally counts as none', () => {
  const noon = at(2026, 12, 24);
  eq(versesReadToday({}, noon), 0, 'empty object');
  eq(versesReadToday({ day: '2026-12-24', keys: 'x' }, noon), 0, 'keys not a list');
  eq(versesReadToday({ day: '2026-12-24', read: { 1: 'x', 2: -1, 3: 7, 4: 0.5 } }, noon), 0.5, 'damaged parts left out');
  eq(withShareRead(null, 1_001_001, 1, noon), { day: '2026-12-24', read: { 1001001: 1 } }, 'nothing stored');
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
