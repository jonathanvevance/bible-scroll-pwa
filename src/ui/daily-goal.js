import {
  MAX_GOAL, MIN_GOAL, dayOf, goalFrom, monthCells, steppedGoal, versesReadToday, withDayMet, withVerseRead,
} from '../core/daily-goal.js';
import { prefs } from '../data/prefs.js';
import { reduceMotion } from './app-state.js';
import { goalDaysChanged } from './backup.js';
import { el } from './dom.js';
import { pauseFeed, settledVerse } from './feed.js';
import { currentTab } from './tabs.js';

// ---------- Daily goal: counting verses read ----------

/** How long a verse stays in view before it counts as read. */
const READ_MS = 3000;

const reflectionSheet = document.getElementById('timeline');
let timedKey = null;
let readTimer = 0;

/** The verse in view with nothing over it, or null. Writing about the verse still counts as reading it. */
function verseInView() {
  if (document.hidden || currentTab() !== 'bible') return null;
  for (const dialog of document.querySelectorAll('dialog[open]')) if (dialog !== reflectionSheet) return null;
  return settledVerse()?.key ?? null;
}

/** Call whenever what is on screen may have changed. A verse counts once it has stayed in view for READ_MS. */
export function checkReading() {
  const key = verseInView();
  if (key === timedKey) return;
  clearTimeout(readTimer);
  timedKey = key;
  if (key) readTimer = setTimeout(() => countRead(key), READ_MS);
}

function countRead(key) {
  prefs.versesToday.set(withVerseRead(prefs.versesToday.get(), key, Date.now()));
  showGoal();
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
let midnightTimer = 0;

function showGoal() {
  const goal = goalFrom(prefs.dailyGoal.get());
  const read = versesReadToday(prefs.versesToday.get(), Date.now());
  const shown = Math.min(read, goal);
  const done = read >= goal;
  for (const fill of fills) {
    // Undashed when full: a dash the whole length still leaves a hairline gap where it meets itself.
    fill.style.strokeDasharray = done ? 'none' : `${(100 * shown) / goal} 100`;
    // A round line end draws a dot even at zero length.
    fill.classList.toggle('empty', shown === 0);
  }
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

  // A new day starts the ring over, even with the app left open overnight.
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(showGoal, new Date().setHours(24, 0, 1, 0) - Date.now());
}

/** Past days keep the goal they had; today follows the count and the goal as they change. */
function recordToday(met) {
  const days = prefs.goalDays.get();
  const next = withDayMet(days, dayOf(Date.now()), met);
  if (next.length === days.length) return;
  prefs.goalDays.set(next);
  goalDaysChanged();
}

const goalMonth = document.getElementById('goalMonth');
const goalCalendar = document.getElementById('goalCalendar');
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });

function showMonth() {
  const now = Date.now();
  const today = dayOf(now);
  const met = new Set(prefs.goalDays.get());
  goalMonth.textContent = monthName.format(now);
  goalCalendar.replaceChildren(
    ...['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w) => el('span', { className: 'goal-weekday', textContent: w })),
    ...monthCells(now).map((cell) => {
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
