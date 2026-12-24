import { versesReadToday, withVerseRead } from '../core/daily-goal.js';
import { prefs } from '../data/prefs.js';
import { settledVerse } from './feed.js';
import { currentTab } from './tabs.js';

// ---------- Daily goal: counting verses read ----------

/** How long a verse stays in view before it counts as read. */
const READ_MS = 3000;
const DAILY_GOAL = 20;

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

// ---------- The ring in the top bar ----------

const ring = document.getElementById('goalRing');
const fill = document.getElementById('goalFill');
const left = document.getElementById('goalLeft');
let midnightTimer = 0;

function showGoal() {
  const read = Math.min(versesReadToday(prefs.versesToday.get(), Date.now()), DAILY_GOAL);
  fill.style.strokeDasharray = `${(100 * read) / DAILY_GOAL} 100`;
  // A round line end draws a dot even at zero length.
  fill.classList.toggle('empty', read === 0);
  left.textContent = String(DAILY_GOAL - read);
  ring.classList.toggle('done', read === DAILY_GOAL);
  ring.setAttribute('aria-label', `${read} of ${DAILY_GOAL} verses read today`);

  // A new day starts the ring over, even with the app left open overnight.
  clearTimeout(midnightTimer);
  midnightTimer = setTimeout(showGoal, new Date().setHours(24, 0, 1, 0) - Date.now());
}

document.addEventListener('visibilitychange', () => {
  checkReading();
  if (!document.hidden) showGoal();
});
showGoal();
