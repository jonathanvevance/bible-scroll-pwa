import {
  MAX_GOAL, MIN_GOAL, goalFrom, goalMet, monthCells, nextDayStart, readingDayOf, secondsFor, shareRead, steppedGoal,
  versesReadToday, wholeVerses, withDayMet, withShareRead,
} from '../core/daily-goal.js';
import { prefs } from '../data/prefs.js';
import { reduceMotion } from './app-state.js';
import { goalDaysChanged } from './backup.js';
import { el } from './dom.js';
import { pauseFeed, settledVerse } from './feed.js';
import { currentTab } from './tabs.js';

// ---------- Daily goal: counting verses read ----------

const reflectionSheet = document.getElementById('timeline');
// Writing every frame would be wasteful; what is unsaved only shows in the pie.
const SAVE_EVERY_MS = 1000;

/** The verse being read: how much of it is read so far, and how many seconds it takes in full. */
let reading = null;
let inViewKey = null;
let frame = 0;

/** The verse in view with nothing over it, or null. Writing about the verse still counts as reading it. */
function verseInView() {
  if (document.hidden || currentTab() !== 'bible') return null;
  for (const dialog of document.querySelectorAll('dialog[open]')) if (dialog !== reflectionSheet) return null;
  return settledVerse();
}

/** Call whenever what is on screen may have changed. The verse in view fills its share of the pie as it is read. */
export function checkReading() {
  const verse = verseInView();
  const key = verse?.key ?? null;
  if (key === inViewKey) return;
  inViewKey = key;
  stopReading();
  if (!verse) return;
  const share = shareRead(prefs.versesToday.get(), key, Date.now());
  if (share >= 1) return;
  const now = performance.now();
  reading = { key, share, seconds: secondsFor(verse.text), last: now, savedAt: now };
  for (const fill of fills) fill.classList.add('live');
  frame = requestAnimationFrame(readOn);
}

function readOn(now) {
  // A long gap means the page was frozen, not read.
  const seconds = Math.min(now - reading.last, 250) / 1000;
  reading.last = now;
  reading.share = Math.min(1, reading.share + seconds / reading.seconds);
  if (reading.share >= 1) { stopReading(); showGoal(); return; }
  if (now - reading.savedAt >= SAVE_EVERY_MS) saveReading();
  showProgress();
  frame = requestAnimationFrame(readOn);
}

function saveReading() {
  prefs.versesToday.set(withShareRead(prefs.versesToday.get(), reading.key, reading.share, Date.now()));
  reading.savedAt = reading.last;
}

function stopReading() {
  if (!reading) return;
  cancelAnimationFrame(frame);
  saveReading();
  reading = null;
  for (const fill of fills) fill.classList.remove('live');
}

/** Verses read today, with the verse being read as far as it has got. */
function totalRead() {
  const tally = prefs.versesToday.get();
  const total = versesReadToday(tally, Date.now());
  if (!reading) return total;
  const saved = shareRead(tally, reading.key, Date.now());
  return total - saved + Math.max(saved, reading.share);
}

// ---------- The pie in the top bar, and its menu ----------

const ring = document.getElementById('goalRing');
const mini = document.getElementById('goalMini');
const fills = document.querySelectorAll('.goal-fill');
const goalMenu = document.getElementById('goalMenu');
const headline = document.getElementById('goalHeadline');
const detail = document.getElementById('goalDetail');
const goalValue = document.getElementById('goalValue');
const less = document.getElementById('goalLess');
const more = document.getElementById('goalMore');
let newDayTimer = 0;
let shownWhole = -1;

/** The pie as it fills, every frame while a verse is read; the words only when a whole verse is added. */
function showProgress() {
  const goal = goalFrom(prefs.dailyGoal.get());
  const total = totalRead();
  if (wholeVerses(total) !== shownWhole || goalMet(total, goal) !== ring.classList.contains('done')) showGoal();
  else drawPie(total, goal);
}

function drawPie(total, goal) {
  const shown = Math.min(total, goal);
  const done = goalMet(total, goal);
  for (const fill of fills) {
    // Undashed when full: a dash the whole length still leaves a hairline gap where it meets itself.
    fill.style.strokeDasharray = done ? 'none' : `${(100 * shown) / goal} 100`;
    fill.classList.toggle('empty', shown === 0);
  }
}

function showGoal() {
  const goal = goalFrom(prefs.dailyGoal.get());
  const total = totalRead();
  const read = wholeVerses(total);
  const done = goalMet(total, goal);
  shownWhole = read;
  drawPie(total, goal);
  ring.classList.toggle('done', done);
  mini.classList.toggle('done', done);
  ring.setAttribute('aria-label', `${read} of ${goal} verses read today`);
  headline.textContent = done ? 'Goal met' : `${read} of ${goal} verses`;
  detail.textContent = done ? `${read} verses read today` : `${goal - read} more to go`;
  goalValue.textContent = String(goal);
  less.disabled = goal <= MIN_GOAL;
  more.disabled = goal >= MAX_GOAL;
  recordToday(done);
  if (!goalMenu.hidden) showMonth();

  // A new day starts the pie over, even with the app left open overnight.
  clearTimeout(newDayTimer);
  newDayTimer = setTimeout(showGoal, nextDayStart(Date.now()) + 1000 - Date.now());
}

/** Past days keep the goal they had; today follows the count and the goal as they change. */
function recordToday(met) {
  const days = prefs.goalDays.get();
  const next = withDayMet(days, readingDayOf(Date.now()), met);
  if (next.length === days.length) return;
  prefs.goalDays.set(next);
  goalDaysChanged();
}

const goalMonth = document.getElementById('goalMonth');
const goalCalendar = document.getElementById('goalCalendar');
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });

function showMonth() {
  const today = readingDayOf(Date.now());
  const noonToday = new Date(`${today}T12:00`).getTime();
  const met = new Set(prefs.goalDays.get());
  goalMonth.textContent = monthName.format(noonToday);
  goalCalendar.replaceChildren(
    ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w) => el('span', { className: 'goal-weekday', textContent: w })),
    ...monthCells(noonToday).map((cell) => {
      if (!cell) return el('span');
      const state = met.has(cell.day) ? 'met' : cell.day === today ? 'today' : cell.day > today ? 'future' : '';
      return el('span', { className: `goal-day ${state}`, textContent: String(cell.date) });
    }),
  );
}

function changeGoal(direction) {
  prefs.dailyGoal.set(steppedGoal(goalFrom(prefs.dailyGoal.get()), direction));
  showGoal();
}

const MENU_CLOSE_MS = 200;
let closeTimer;

/** Not a sheet: it opens under the top bar, so the ring can close it again. */
function openGoalMenu() {
  clearTimeout(closeTimer);
  goalMenu.classList.remove('closing');
  pauseFeed();
  goalMenu.hidden = false;
  showGoal();
}

/** Shrinks back into the ring, the way it came out, then hides. */
function closeGoalMenu() {
  if (goalMenu.hidden || goalMenu.classList.contains('closing')) return;
  if (reduceMotion.matches) { goalMenu.hidden = true; return; }
  goalMenu.classList.add('closing');
  closeTimer = setTimeout(() => {
    goalMenu.classList.remove('closing');
    goalMenu.hidden = true;
  }, MENU_CLOSE_MS);
}

ring.addEventListener('click', () => {
  if (goalMenu.hidden || goalMenu.classList.contains('closing')) openGoalMenu();
  else closeGoalMenu();
});
goalMenu.addEventListener('click', (e) => { if (e.target === goalMenu) closeGoalMenu(); });
less.addEventListener('click', () => changeGoal(-1));
more.addEventListener('click', () => changeGoal(1));
addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGoalMenu(); });

document.addEventListener('visibilitychange', () => {
  checkReading();
  if (!document.hidden) showGoal();
});
// Once every module has loaded: recording today can reach the backup module, which may not have yet.
queueMicrotask(showGoal);
