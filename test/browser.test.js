// NODE_PATH=<where playwright is> node test/browser.test.js [folder for pictures]
// Plays every level through the buttons a player has, from an empty table to the win.
const assert = require('assert'), path = require('path'), { chromium } = require('playwright');
const url = 'file://' + path.resolve(__dirname, '../index.html'), pics = process.argv[2];

function playAll(n) { // runs in the page
  const $ = id => document.getElementById(id), E = Game.E, st = () => Game.state.st, click = id => { if ($(id).disabled) throw Error(id + ' is disabled'); $(id).click(); };
  const pad = {}; let presses = 0;
  const select = want => {
    if ($('bMulti').getAttribute('aria-pressed') === 'true') click('bMulti');
    click('t' + want[0]); if (want.length > 1) { click('bMulti'); want.slice(1).forEach(i => click('t' + i)); }
    if (String(Game.sel) !== String(want)) throw Error('selection is ' + Game.sel);
  };
  const go = dir => {
    const i = Game.sel[0], was = st()[i].p.slice();
    click('p' + pad[dir]); presses++;
    if (E.DIRS[dir].some((v, k) => st()[i].p[k] - was[k] !== v)) throw Error('arrow did not move the plate: ' + dir);
  };
  const route = (i, goal) => { // shortest free path through the air
    const key = p => p.join(), from = st()[i].p, seen = { [key(from)]: null }, q = [from];
    for (const p of q) {
      if (key(p) === key(goal)) { const out = []; for (let c = key(p); seen[c]; c = seen[c][0]) out.push(seen[c][1]); return out.reverse(); }
      const s = st().slice(); s[i] = { ...s[i], p };
      for (let d = 0; d < 6; d++) {
        const r = p.map((v, k) => v + E.DIRS[d][k]);
        if (r.some(v => v < -14 || v > 22) || key(r) in seen || E.blockers(s, [i], d).length) continue;
        seen[key(r)] = [key(p), d]; q.push(r);
      }
    }
    throw Error('no way for plate ' + i);
  };
  for (const s of E.buildSteps(n)) {
    if (n && E.level === 'big') s.from = s.from.map(q => q && { ...q, p: [q.p[0] - 12, q.p[1], q.p[2]] }); // its parts lie far to the right
    s.from.forEach((want, i) => {
      if (!want || st()[i]) return;
      if ($('bMulti').getAttribute('aria-pressed') === 'true') click('bMulti');
      click('t' + i);
      if (!('0' in pad)) for (let b = 0; b < 6; b++) { // learn which arrow is which
        const was = st()[i].p.slice(); click('p' + b);
        const d = E.DIRS.findIndex(v => v.every((x, k) => st()[i].p[k] - was[k] === x)); if (d < 0) throw Error('dead arrow'); pad[d] = b; click('bUndo');
      }
      if (st()[i].ax !== want.ax) click('bRot');
      if (st()[i].m !== want.m) click('bEnd');
      if (st()[i].f !== want.f) click('bFlip');
      route(i, want.p).forEach(go);
    });
    select(s.sel);
    for (let k = 0; k < s.n; k++) go(s.dir);
  }
  return { won: Game.state.won, presses, steps: Game.state.steps };
}

async function open(b, viewport, reducedMotion = 'reduce') {
  const p = await b.newPage({ viewport, reducedMotion }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.route(/fonts\.g/, r => r.abort());
  await p.goto(url); await p.waitForTimeout(500);
  return { p, errs };
}
const shooter = (p, name) => s => pics && p.screenshot({ path: path.join(pics, `${name}-${s}.png`) });
async function finish(p, errs, what) {
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errs, []); await p.close(); console.log(what);
}

async function handling(b, name, viewport) {
  const { p, errs } = await open(b, viewport, 'no-preference'), shot = shooter(p, name);
  await shot('start');
  await p.click('#lv-big');

  // Drag a plate with the pointer: it slides the way it is dragged, and stops at a solid plate.
  await p.click('#t0');
  const still = async () => { await p.waitForTimeout(60); await p.waitForFunction(() => Game.still); };
  const grab = i => p.evaluate(i => { const hits = [], r = document.getElementById('cv').getBoundingClientRect(); for (let y = 6; y < r.height; y += 11) for (let x = 6; x < r.width; x += 11) if (Game.at({ clientX: r.left + x, clientY: r.top + y }) === i) hits.push([r.left + x, r.top + y]); return hits[hits.length >> 1]; }, i);
  const drag = async (i, dir, cells) => {
    await still(); const [x, y] = await grab(i), [dx, dy] = await p.evaluate(d => Game.onScreen(d), dir);
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx * cells, y + dy * cells, { steps: 12 }); await p.mouse.up(); await still();
  };
  const pos = i => p.evaluate(i => Game.state.st[i].p, i);
  await drag(0, 4, 3); assert.deepEqual(await pos(0), [0, 1, 3]);
  await drag(0, 1, 2); assert.deepEqual(await pos(0), [-2, 1, 3]);
  await p.click('#bUndo'); await p.click('#bUndo'); assert.deepEqual(await pos(0), [0, 1, 0]);
  for (const i of [1, 2, 3, 4]) await p.click('#t' + i);
  assert.deepEqual(await pos(4), [1, 0, 5]);
  await drag(4, 5, 5.4); const low = await pos(4); assert(low[2] < 5 && low[2] > 0, 'plate 5 must slide down and then stop, but is at ' + low);
  assert(/擋住/.test(await p.textContent('#msg')));
  assert.equal(await p.evaluate(() => Game.E.clashes(Game.state.st).length), 0);
  await shot('blocked');

  // Tie plates 1, 2 and 5 into a group: picking or dragging one moves all; undo, saving and untying work.
  const at = () => p.evaluate(() => Game.state.st.map(q => q && q.p.join()));
  await p.click('#t0'); assert(await p.isDisabled('#bGroup'));
  await p.click('#bMulti'); await p.click('#t1'); await p.click('#t4'); await p.click('#bGroup');
  await p.click('#t2'); await p.click('#t1'); assert.deepEqual(await p.evaluate(() => Game.sel), [0, 1, 4]);
  await shot('group'); await p.click('#t2');
  const from = await at(); await drag(0, 4, 2); const to = await at();
  assert.deepEqual(to.map((v, i) => v !== from[i]), from.map((v, i) => [0, 1, 4].includes(i)));
  await p.click('#bUndo'); assert.deepEqual(await at(), from);
  await p.reload(); await p.click('#t4'); assert.deepEqual(await p.evaluate(() => Game.sel), [0, 1, 4]);
  await p.click('#bMulti'); await p.click('#t2'); assert.equal(await p.textContent('#bGroup'), '組合');
  await p.click('#t0'); assert.deepEqual(await p.evaluate(() => Game.sel), [2]); await p.click('#bMulti');
  await p.click('#t0'); assert.equal(await p.textContent('#bGroup'), '拆開組'); await p.click('#bGroup');
  await p.click('#t0'); assert.deepEqual(await p.evaluate(() => Game.sel), [0]);

  // The game is still there after a reload.
  await p.reload(); assert.deepEqual(await pos(4), low);
  await finish(p, errs, name + ': dragging, blocking, grouping and saving passed');
}

async function showing(b, name, viewport) {
  const { p, errs } = await open(b, viewport), shot = shooter(p, name), state = () => p.evaluate(() => JSON.stringify(Game.state.st));
  await p.click('#lv-big'); for (const i of [0, 1, 4]) await p.click('#t' + i);
  const mine = await state();

  // The demonstration runs to its end and leaves the player's game alone.
  await p.click('#bHint'); await p.click('#h3');
  while (!(await p.isDisabled('#dNext'))) { await p.click('#dNext'); await p.waitForTimeout(80); if ((await p.textContent('#demoText')).startsWith('第 9')) { await shot('demo'); } }
  await p.click('#dQuit'); assert.equal(await state(), mine);
  await finish(p, errs, name + ': demonstration passed');
}

async function winning(b, name, viewport, level, n = 0) {
  const { p, errs } = await open(b, viewport), shot = shooter(p, `${name}-${level}${n || ''}`);
  await p.click('#lv-' + level);
  const r = await p.evaluate(playAll, n); assert(r.won, level + ' was not won');
  await p.waitForSelector('#win[open]'); await p.waitForTimeout(300); await shot('win');
  assert((await p.inputValue('#share')).includes(await p.evaluate(() => Game.E.name)));
  assert.equal(await p.isVisible('#bNext'), level !== 'big');
  await p.click('#win [data-close]'); await p.waitForTimeout(500); await shot('done');

  // Easy mode: plates pass through each other, clashes show, and any fitting layout wins.
  await p.click('#bMenu'); await p.click('#ghostOn'); await shot('menu'); await p.click('#lv-' + level);
  for (let i = 0; i < await p.evaluate(() => Game.E.COUNT); i++) await p.click('#t' + i);
  await p.waitForTimeout(700); assert(/撞住/.test(await p.textContent('#msg'))); await shot('ghost');
  await finish(p, errs, `${name}: ${level}, solution ${n} built by hand, ${JSON.stringify(r)}; easy mode passed`);
}
// A game and best times saved by the first version, which had one puzzle and no levels, still load.
async function oldSave(b) {
  const p = await b.newPage({ reducedMotion: 'reduce' }), errs = [], st = Array(8).fill(null); st[2] = { ax: 1, m: true, f: false, p: [3, 0, 2] };
  p.on('pageerror', e => errs.push(e.message)); await p.route(/fonts\.g/, r => r.abort());
  await p.addInitScript(v => localStorage.setItem('eight-plate-lock', v), JSON.stringify({ g: { mode: 'real', st, steps: 3, secs: 41, hinted: 0, won: false, started: true }, best: { real: 500 } }));
  await p.goto(url); await p.waitForTimeout(300);
  assert.deepEqual(await p.evaluate(() => [Game.state.level, Game.state.st, Game.state.secs >= 41]), ['big', st, true]);
  await p.click('#bMenu'); assert(/8:20/.test(await p.textContent('#lv-big')));
  await p.click('#lv-exp'); assert.equal(await p.evaluate(() => document.querySelectorAll('#tray button').length), 6);
  await finish(p, errs, 'old saved game passed');
}

(async () => {
  const b = await chromium.launch();
  try { const D = { width: 1100, height: 720 }, P = { width: 390, height: 760 };
    const jobs = [() => handling(b, 'desk', D), () => handling(b, 'phone', P), () => showing(b, 'desk', D), () => showing(b, 'phone', P), () => oldSave(b),
      () => winning(b, 'phone', P, 'easy'), () => winning(b, 'desk', D, 'adv'), () => winning(b, 'phone', P, 'exp'), () => winning(b, 'desk', D, 'big'), () => winning(b, 'phone', P, 'big', 1)];
    const worker = async () => { while (jobs.length) await jobs.shift()(); };
    await Promise.all([worker(), worker(), worker(), worker()]); }
  finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
