import { test, ok, eq } from './runner.js';

// Loads the real app in a phone-sized frame. A module that fails to load (a wrong import, or one
// used before it is ready) stops start-up, so the loading message never goes away.
const until = async (check, ms = 10_000) => {
  for (const end = performance.now() + ms; performance.now() < end;) {
    const value = check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
};

/** Opens `src` in a phone-sized frame and waits for the feed's first verse page. */
async function boot(src = 'index.html') {
  const frame = Object.assign(document.createElement('iframe'), { src, width: 390, height: 844 });
  document.body.append(frame);
  const doc = await until(() => frame.contentDocument?.querySelector('.page.verse') && frame.contentDocument, 20_000);
  const appModule = (path) => frame.contentWindow.eval(`import('${new URL(path, frame.contentWindow.location)}')`);
  return { frame, doc, appModule };
}

test('the app starts and shows the feed', async () => {
  const frame = Object.assign(document.createElement('iframe'), { src: 'index.html', width: 390, height: 844 });
  document.body.append(frame);
  const doc = await until(() => frame.contentDocument?.getElementById('feed') && frame.contentDocument);
  ok(doc, 'page loaded');
  const loading = () => doc.getElementById('loading');
  await until(() => !loading() || loading().textContent.startsWith("Couldn't"));
  eq(loading()?.textContent ?? null, null, 'loading message');
  ok(doc.getElementById('feed').children.length > 0, 'feed has pages');
  ok(doc.querySelector('.page.verse .actions [data-action="like"]'), 'verse actions rendered');
  frame.remove();
});

test('the Jump sheet opens on the book being read', async () => {
  const { frame, doc } = await boot();
  ok(doc, 'app started');
  const errors = [];
  frame.contentWindow.addEventListener('error', (e) => errors.push(e.message));
  doc.getElementById('jumpButton').click();
  ok(doc.getElementById('jump').open, 'sheet open');
  ok(doc.getElementById('readingBook').textContent, 'book being read');
  ok(doc.getElementById('readingChapter').textContent.startsWith('Reading · Ch '), 'chapter being read');
  eq(errors, [], 'errors');
  frame.remove();
});

test('sliding off a tab or a top-bar button does nothing', async () => {
  const { frame, doc } = await boot();
  const win = frame.contentWindow;
  const slideOff = (target) => {
    const rect = target.getBoundingClientRect();
    const at = (dy) => new win.Touch({ identifier: 1, target, clientX: rect.left + 10, clientY: rect.top + 10 + dy });
    target.dispatchEvent(new win.TouchEvent('touchstart', { bubbles: true, touches: [at(0)], changedTouches: [at(0)] }));
    target.dispatchEvent(new win.TouchEvent('touchmove', { bubbles: true, touches: [at(200)], changedTouches: [at(200)] }));
    target.dispatchEvent(new win.TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [at(200)] }));
    target.click();
  };
  slideOff(doc.querySelector('[data-tab="reflections"]'));
  ok(doc.getElementById('reflectionsView').hidden, 'still on the Bible tab');
  await new Promise((r) => setTimeout(r, 450));
  slideOff(doc.getElementById('jumpButton'));
  ok(!doc.getElementById('jump').open, 'Jump sheet stays closed');
  frame.remove();
});

test('with History open, a tap on the Jump pill only closes History', async () => {
  const { frame, doc } = await boot();
  const jumpButton = doc.getElementById('jumpButton');
  const history = doc.getElementById('historyButton');
  history.hidden = false;
  doc.getElementById('historyMenu').hidden = false;
  const centre = (node) => { const r = node.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  doc.elementFromPoint(...centre(jumpButton)).click();
  await new Promise((r) => setTimeout(r, 250));
  ok(doc.getElementById('historyMenu').hidden, 'History closed, after its animation');
  ok(!doc.getElementById('jump').open, 'Jump sheet not opened');
  doc.getElementById('historyMenu').hidden = false;
  ok(history.contains(doc.elementFromPoint(...centre(history))), 'the History pill still takes taps');
  frame.remove();
});

test('pressed looks come from the press guard, never :active', async () => {
  const { frame, doc } = await boot();
  const rules = (list) => [...list].flatMap((r) => (r.cssRules ? [r, ...rules(r.cssRules)] : [r]));
  const selectors = rules([...doc.styleSheets].flatMap((s) => [...s.cssRules])).map((r) => r.selectorText ?? '');
  eq(selectors.filter((s) => s.includes(':active')), [], ':active rules');
  ok(selectors.some((s) => s.includes('.pressed')), 'a .pressed rule');
  frame.remove();
});

// The app's own modules, from inside the frame, so a test can write to the journal the app shows.
test('an open Liked or Reflections tab updates when the journal changes', async () => {
  const { frame, doc, appModule } = await boot();
  ok(doc, 'app started');
  const { journal } = await appModule('src/ui/app-state.js');
  const { LIKE } = await appModule('src/ui/actions.js');
  const JOHN_3_16 = 43_003_016;
  const card = (list) => doc.querySelector(`#${list} [data-key="${JOHN_3_16}"]`);

  doc.querySelector('[data-tab="liked"]').click();
  await journal.importMarks(LIKE, [{ verseKey: JOHN_3_16, createdAt: Date.now() }]);
  ok(await until(() => card('likedList')), 'a restored like appears in Liked');
  await journal.toggleMark(LIKE, JOHN_3_16);
  ok(await until(() => !card('likedList')), 'an unliked verse leaves Liked');

  doc.querySelector('[data-tab="reflections"]').click();
  const row = await journal.add('A test reflection', JOHN_3_16);
  ok(await until(() => card('reflectionsList')?.textContent.includes('A test reflection')), 'a new reflection appears');
  await journal.delete(row);
  ok(await until(() => !card('reflectionsList')), 'a deleted reflection leaves');
  frame.remove();
});

test('a verse counts as read after 3 seconds in view; leaving the Bible tab starts the wait over', async () => {
  const { frame, doc, appModule } = await boot();
  ok(doc, 'app started');
  const { prefs } = await appModule('src/data/prefs.js');
  const { goToVerse } = await appModule('src/ui/feed.js');
  const { showTab } = await appModule('src/ui/tabs.js');
  const saved = { lastVerse: prefs.lastVerse.get(), versesToday: prefs.versesToday.get(), goalDays: prefs.goalDays.get() };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const { readingDayOf, secondsFor, shareRead } = await appModule('src/core/daily-goal.js');
  const { currentVerse } = await appModule('src/ui/feed.js');
  const ring = doc.getElementById('goalRing');
  const GENESIS_1_2 = 1_001_002;
  const share = () => shareRead(prefs.versesToday.get(), GENESIS_1_2, Date.now());
  const nineteenOthers = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [43_003_001 + i, 1]));

  prefs.versesToday.set({ day: readingDayOf(Date.now()), read: nineteenOthers });
  goToVerse(GENESIS_1_2);
  await wait(1000);
  const seconds = secondsFor(currentVerse().text);
  showTab('reflections');
  const partly = share();
  ok(partly > 0 && partly < 1, `part of the verse kept on leaving (${partly})`);
  await wait(500);
  eq(share(), partly, 'nothing more while away');
  ok(!ring.classList.contains('done'), 'not met yet');
  showTab('bible');
  await wait(seconds * 1000 + 500);
  eq(share(), 1, 'carries on from the part read, then counts in full');
  ok(ring.classList.contains('done'), 'the ring shows the goal met');
  eq(ring.getAttribute('aria-label'), '20 of 20 verses read today', 'ring label');

  prefs.lastVerse.set(saved.lastVerse);
  prefs.versesToday.set(saved.versesToday);
  prefs.goalDays.set(saved.goalDays);
  frame.remove();
});

test("the ring's menu shows today's count and changes the goal", async () => {
  const { frame, doc, appModule } = await boot();
  ok(doc, 'app started');
  const { prefs } = await appModule('src/data/prefs.js');
  const { readingDayOf } = await appModule('src/core/daily-goal.js');
  const saved = { dailyGoal: prefs.dailyGoal.get(), versesToday: prefs.versesToday.get(), goalDays: prefs.goalDays.get() };
  const text = (id) => doc.getElementById(id).textContent;
  const today = readingDayOf(Date.now());
  const todayCell = () => [...doc.querySelectorAll('.goal-day')].find((d) => d.textContent === String(Number(today.slice(8))));
  prefs.dailyGoal.clear();
  prefs.goalDays.set([]);
  // The verse on screen is one of the twelve, read in full already, so nothing adds to the count meanwhile.
  const onScreen = (await appModule('src/ui/feed.js')).currentVerse()?.key ?? 43_003_012;
  const twelve = Object.fromEntries([...Array.from({ length: 11 }, (_, i) => 43_003_001 + i), onScreen].map((k) => [k, 1]));
  prefs.versesToday.set({ day: today, read: { ...twelve, 44_001_001: 0.5 } });

  doc.getElementById('goalRing').click();
  ok(!doc.getElementById('goalMenu').hidden, 'menu open');
  eq([text('goalHeadline'), text('goalDetail'), text('goalValue')], ['12 of 20 verses', '8 more to go', '20'], 'today');
  ok(todayCell().classList.contains('today') && !todayCell().classList.contains('met'), 'today outlined, not filled');
  doc.getElementById('goalLess').click();
  doc.getElementById('goalLess').click();
  eq(prefs.dailyGoal.get(), 10, 'goal stored');
  eq([text('goalHeadline'), text('goalDetail')], ['Goal met', '12 verses read today'], 'met at the lower goal');
  ok(doc.getElementById('goalRing').classList.contains('done'), 'the ring shows it too');
  eq(prefs.goalDays.get(), [today], 'today recorded');
  ok(todayCell().classList.contains('met'), 'today filled in');
  doc.getElementById('goalMore').click();
  doc.getElementById('goalMore').click();
  doc.getElementById('goalMore').click();
  eq(prefs.goalDays.get(), [], 'raising the goal past the count takes today back out');
  doc.getElementById('goalLess').click();
  doc.getElementById('goalLess').click();
  doc.getElementById('goalLess').click();
  doc.getElementById('goalLess').click();
  doc.getElementById('goalLess').click();
  ok(doc.getElementById('goalLess').disabled, 'no lower than 5');
  doc.getElementById('goalRing').click();
  ok(await until(() => doc.getElementById('goalMenu').hidden), 'the ring closes it again');

  if (saved.dailyGoal) prefs.dailyGoal.set(saved.dailyGoal); else prefs.dailyGoal.clear();
  prefs.versesToday.set(saved.versesToday);
  prefs.goalDays.set(saved.goalDays);
  frame.remove();
});

test('a backup restores from its .json (iPhone) and .txt (Android) file', async () => {
  const { frame, doc, appModule } = await boot();
  const win = frame.contentWindow;
  const { journal } = await appModule('src/ui/app-state.js');
  const { LIKE } = await appModule('src/ui/actions.js');
  const { prefs } = await appModule('src/data/prefs.js');
  const PSALM_100_1 = 19_100_001;
  const backedUpBefore = prefs.lastBackupAt.get();
  const BODY = 'Round trip reflection';
  await journal.add(BODY, 43_003_016);
  if (!journal.isMarked(LIKE, PSALM_100_1)) await journal.toggleMark(LIKE, PSALM_100_1);
  const forget = async () => {
    await journal.delete((await journal.allComments()).find((c) => c.body === BODY));
    await journal.toggleMark(LIKE, PSALM_100_1);
  };
  const restored = async () => (await journal.allComments()).some((c) => c.body === BODY) && journal.isMarked(LIKE, PSALM_100_1);
  let shared = null;
  Object.defineProperty(win.navigator, 'canShare', { configurable: true, value: () => true });
  Object.defineProperty(win.navigator, 'share', { configurable: true, value: async ({ files }) => { shared = files[0]; } });
  win.confirm = () => true;

  doc.querySelector('.you-button').click();
  ok(await until(() => !doc.getElementById('backupNow').disabled), 'backup ready');
  doc.getElementById('backupNow').click();
  ok(await until(() => shared), 'shared a file');
  eq([shared.name, shared.type], ['Bible Scroll backup.json', 'application/json'], 'the iPhone file');
  ok(doc.getElementById('restoreFile').accept.includes('.txt'), 'the picker offers .txt files');

  // The Android file is the same text under the name and type Android shares.
  const android = new win.File([await shared.text()], 'Bible Scroll backup.txt', { type: 'text/plain' });
  for (const file of [shared, android]) {
    await forget();
    ok(!(await restored()), 'gone before restoring');
    const input = doc.getElementById('restoreFile');
    const picked = new win.DataTransfer();
    picked.items.add(file);
    input.files = picked.files;
    input.dispatchEvent(new win.Event('change'));
    let back = false;
    for (const end = performance.now() + 5_000; !back && performance.now() < end;) {
      back = await restored();
      if (!back) await new Promise((r) => setTimeout(r, 100));
    }
    ok(back, `restored from ${file.name}`);
  }

  await forget();
  if (backedUpBefore) prefs.lastBackupAt.set(backedUpBefore); else prefs.lastBackupAt.clear();
  frame.remove();
});

test('Reflections search matches only the reflection text, from any period', async () => {
  const { frame, doc, appModule } = await boot();
  const { journal } = await appModule('src/ui/app-state.js');
  const PSALM_23_1 = 19_023_001;
  const rows = [
    await journal.add('My Shepherd walks ahead', 43_010_011, Date.now() - 400 * 86_400_000),
    await journal.add('Still waters', PSALM_23_1),
  ];
  doc.querySelector('[data-tab="reflections"]').click();
  doc.getElementById('searchButton').click();
  ok(doc.getElementById('reflectionsView').classList.contains('searching'), 'searching');
  const field = doc.getElementById('reflectionsQuery');
  field.value = 'shepherd';
  field.dispatchEvent(new frame.contentWindow.Event('input'));
  const texts = () => [...doc.querySelectorAll('#reflectionsList .reflection-text')].map((n) => n.textContent);
  ok(await until(() => texts().length), 'results shown');
  eq(texts(), ['My Shepherd walks ahead'], 'a year-old match; not Psalm 23 through its verse text');
  field.value = 'nothing like this';
  field.dispatchEvent(new frame.contentWindow.Event('input'));
  ok(await until(() => !doc.getElementById('reflectionsEmpty').hidden), 'says nothing matched');
  doc.getElementById('searchCancel').click();
  ok(!doc.getElementById('reflectionsView').classList.contains('searching'), 'Cancel ends the search');
  for (const row of rows) await journal.delete(row);
  frame.remove();
});

test('choosing reflections from search shares them oldest first', async () => {
  const { frame, doc, appModule } = await boot();
  const { journal } = await appModule('src/ui/app-state.js');
  const rows = [
    await journal.add('Second grace', 19_023_001),
    await journal.add('First grace', 43_003_016, Date.now() - 86_400_000),
    await journal.add('Not this one', 43_010_011),
  ];
  let shared = null;
  Object.defineProperty(frame.contentWindow.navigator, 'share', { configurable: true, value: async ({ text }) => { shared = text; } });
  doc.querySelector('[data-tab="reflections"]').click();
  doc.getElementById('searchButton').click();
  const field = doc.getElementById('reflectionsQuery');
  field.value = 'grace';
  field.dispatchEvent(new frame.contentWindow.Event('input'));
  const cards = () => [...doc.querySelectorAll('#reflectionsList .reflection-card')];
  ok(await until(() => cards().length === 2), 'two matches');
  doc.querySelector('#reflectionsSearch .choose-button').click();
  ok(field.readOnly, 'the search is locked while choosing');
  ok(doc.getElementById('chooseShare').disabled, 'nothing to share yet');
  for (const card of cards()) card.click();
  eq(doc.getElementById('chooseShare').textContent.trim(), 'Share 2', 'count');
  eq(cards().filter((c) => c.classList.contains('chosen')).length, 2, 'both ticked');
  doc.getElementById('chooseShare').click();
  ok(await until(() => shared), 'shared');
  ok(shared.indexOf('First grace') < shared.indexOf('Second grace'), 'oldest first');
  ok(shared.includes('(John 3:16') && !shared.includes('Not this one'), 'verses with their reflections');
  doc.getElementById('chooseCancel').click();
  ok(!doc.getElementById('reflectionsView').classList.contains('choosing') && !field.readOnly, '✕ ends choosing');
  ok(!cards().some((c) => c.classList.contains('chosen')), 'ticks cleared');
  for (const row of rows) await journal.delete(row);
  frame.remove();
});

test("a verse's reflections edit (with Cancel and Save), share or delete from •••", async () => {
  const { frame, doc, appModule } = await boot();
  const { journal } = await appModule('src/ui/app-state.js');
  const page = doc.querySelector('.page.verse');
  const key = Number(page.dataset.id.slice(1));
  const row = await journal.add('Shared from the sheet', key);
  let shared = null;
  Object.defineProperty(frame.contentWindow.navigator, 'share', { configurable: true, value: async ({ text }) => { shared = text; } });
  frame.contentWindow.confirm = () => true;
  page.querySelector('[data-action="reflect"]').click();
  const item = await until(() => doc.querySelector('#timelineList .reflection-row'));
  ok(item, 'reflection listed');
  const menu = doc.getElementById('reflectionMenu');
  const more = { click: () => doc.querySelector('#timelineList .reflection-icon').click() };
  more.click();
  ok(!menu.hidden && menu.closest('.reflection-row'), 'menu opens on its reflection');
  doc.getElementById('menuShare').click();
  ok(await until(() => shared?.endsWith('Shared from the sheet')), 'shared');
  ok(menu.hidden, 'menu closes');

  const text = doc.getElementById('composerText');
  const [done, cancel, save] = ['#timeline [data-close]', '#cancelEdit', '#saveEdit'].map((s) => doc.querySelector(s));
  more.click();
  doc.getElementById('menuEdit').click();
  eq(text.value, 'Shared from the sheet', 'the text to edit');
  ok(done.hidden && !cancel.hidden && !save.hidden, 'Cancel and Save replace Done');
  text.value = 'Not kept';
  cancel.click();
  ok(await until(() => !done.hidden && save.hidden && text.value === ''), 'Cancel ends the edit');
  eq((await journal.comments(key)).find((c) => c.id === row.id).body, 'Shared from the sheet', 'Cancel keeps the original');
  more.click();
  doc.getElementById('menuEdit').click();
  text.value = 'Edited from the sheet';
  save.click();
  ok(await until(() => doc.querySelector('#timelineList .reflection-body')?.textContent === 'Edited from the sheet'), 'Save changes it');
  ok(!done.hidden && cancel.hidden, 'Done is back');
  more.click();
  doc.getElementById('menuDelete').click();
  ok(await until(() => !doc.querySelector('#timelineList .reflection-row')), 'deleted');
  ok(!(await journal.comments(key)).some((c) => c.id === row.id), 'gone from the journal');
  doc.querySelector('#timeline [data-close]').click();
  frame.remove();
});

test('the Malayalam app shows its own text and keeps its data apart from English', async () => {
  const { frame, doc, appModule } = await boot('ml/index.html');
  ok(doc, 'app started');
  ok(/[\u0D00-\u0D7F]/.test(doc.querySelector('.page.verse .verse-text').textContent), 'verse in Malayalam');
  ok(doc.getElementById('attribution').textContent.includes('സത്യവേദപുസ്തകം'), 'attribution');
  const { journal } = await appModule('../src/ui/app-state.js');
  const { prefs } = await appModule('../src/data/prefs.js');
  const { Journal } = await import('../src/data/journal.js');

  const PSALM_23_1 = 19_023_001;
  const before = localStorage.getItem('lastVerseKey');
  await journal.toggleMark('favourite', PSALM_23_1);
  prefs.lastVerse.set(PSALM_23_1);
  const english = await Journal.open('bible-scroll');
  ok(journal.isMarked('favourite', PSALM_23_1), 'liked in Malayalam');
  eq(english.isMarked('favourite', PSALM_23_1), false, 'not in the English journal');
  eq(localStorage.getItem('ml.lastVerseKey'), String(PSALM_23_1), 'setting stored under ml.');
  eq(localStorage.getItem('lastVerseKey'), before, 'English setting untouched');
  ok((await indexedDB.databases()).some((d) => d.name === 'bible-scroll-ml'), 'own database');
  await journal.toggleMark('favourite', PSALM_23_1);
  prefs.lastVerse.clear();
  frame.remove();
});

test('every file each app caches for offline use exists', async () => {
  for (const worker of ['sw.js', 'ml/sw.js']) {
    const text = await (await fetch(worker)).text();
    const value = (name) => new RegExp(`const ${name} = '([^']*)';`).exec(text)[1];
    const list = text.slice(text.indexOf('const ASSETS = ['), text.indexOf('].map('));
    const own = ['./', 'index.html', 'manifest.webmanifest', value('BIBLE')];
    const shared = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => !own.includes(f));
    for (const file of [...own, ...shared.map((f) => value('SHARED') + f)]) {
      const url = new URL(file, new URL(worker, location));
      eq((await fetch(url, { method: 'HEAD' })).status, 200, `${worker}: ${file}`);
    }
  }
});

test('every sheet opens through openSheet, which pauses the feed', async () => {
  const text = await (await fetch('sw.js')).text();
  const files = [...text.matchAll(/'(src\/[^']+\.js)'/g)].map((m) => m[1]);
  ok(files.length > 10, 'found the modules');
  for (const file of files) {
    const source = await (await fetch(file)).text();
    const calls = (source.match(/\.showModal\(/g) ?? []).length;
    eq(calls, file === 'src/ui/sheets.js' ? 1 : 0, `showModal() in ${file}`);
  }
});

test('opening a sheet mid-glide keeps the reader on the page they saw', async () => {
  const { frame, doc } = await boot();
  const feed = doc.getElementById('feed');
  const pages = () => [...feed.children];
  const offset = (page) => page.getBoundingClientRect().top - feed.getBoundingClientRect().top;
  const settled = (page) => until(() => Math.abs(offset(page)) <= 2 && page, 3000);
  const before = localStorage.getItem('lastVerseKey');

  const boundary = pages().find((p, i) => i > 0 && p.matches('.boundary') && !p.dataset.id.endsWith('-0'));
  const lastVerse = boundary.previousElementSibling;
  feed.scrollTop += offset(lastVerse);
  ok(await settled(lastVerse), 'on the last verse of a chapter');
  await until(() => localStorage.getItem('lastVerseKey') === lastVerse.dataset.id.slice(1), 3000);
  feed.scrollTop += offset(boundary);
  ok(await until(() => feed.style.scrollSnapType === 'none', 3000), 'the glide to the next chapter started');

  doc.getElementById('jumpButton').click();
  await new Promise((r) => setTimeout(r, 1500));
  ok(Math.abs(offset(boundary)) <= 2, `back on the chapter break (off by ${offset(boundary)}px)`);
  eq(localStorage.getItem('lastVerseKey'), lastVerse.dataset.id.slice(1), 'reading place');
  if (before) localStorage.setItem('lastVerseKey', before);
  frame.remove();
});

// Last, since it leaves the English test database at a version the app can't open.
test('the app stops with a message when another tab upgrades its database', async () => {
  const { frame, doc } = await boot();
  ok(doc, 'app started');
  const upgrade = indexedDB.open('bible-scroll', 99);
  await new Promise((resolve) => { upgrade.onsuccess = resolve; upgrade.onblocked = resolve; upgrade.onerror = resolve; });
  upgrade.result?.close();
  const note = await until(() => doc.querySelector('#loading.stopped'));
  ok(note?.textContent.includes('another tab'), 'message');
  frame.remove();
  await new Promise((resolve) => { const r = indexedDB.deleteDatabase('bible-scroll'); r.onsuccess = resolve; r.onerror = resolve; });
});
