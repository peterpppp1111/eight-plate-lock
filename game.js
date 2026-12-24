// Drawing, input and the flow of a game. The rules are in engine.js.
{
  const $ = id => document.getElementById(id), T = THREE;
  const ZS = 1.42;                       // one cell of height, in cells of length
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const METAL = ['#e9d7b4', '#aebac0', '#cf8d62', '#8fae9b', '#d9b0b0', '#7f9cc4'];   // identical plates share a metal
  const KEY = 'eight-plate-lock';
  const ORDER = ['easy', 'adv', 'exp', 'big'];
  let E = Engines.make('easy');          // the rules of the level on the table
  const empty = () => Array(E.COUNT).fill(null);

  let g = { level: 'easy', mode: 'real', st: empty(), grp: empty(), steps: 0, secs: 0, hinted: 0, won: false, started: false };
  let best = {}, undo = [], sel = [], multi = false, demo = null, attract = false, last = null, steps = [], demoTimer = 0;
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); 
    if (s.g) { const v = { level: 'big', ...s.g }; if (ORDER.includes(v.level) && v.st.length === 2 * Engines.LEVELS[v.level].size) g = v; } // games saved before there were levels are the big one
    for (const k in s.best || {}) best[k.includes(':') ? k : 'big:' + k] = s.best[k]; } catch (e) { /* storage is optional */ }
  g.grp = g.grp || empty();              // grp[i]: the number of the group that plate i is in, or null
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ g, best })); } catch (e) { /* same */ } };
  const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const names = a => a.map(i => i + 1).join('、') + ' 號';
  const ghost = () => g.mode === 'ghost', slot = () => g.level + ':' + g.mode;
  const nice = (l, m) => { const v = Engines.LEVELS[l]; return `${v.size}×${v.size} ${v.name}${m === 'ghost' ? '・穿透練習' : ''}`; };

  // ---- one outline for both the flat drawings and the solid plates (y up, u right) ----
  function outline(s, H) {
    const p = [], h = H / 4, r = .45, top = [], bot = [], L = 2 * s.length + 1;
    s.forEach((d, k) => (d > 0 ? top : bot).push([2 * k + 1, Math.abs(d) * h]));
    p.push(['M', r, 0]);
    for (const [u, d] of bot) p.push(['L', u, 0], ['L', u, d - .2], ['Q', u, d, u + .2, d], ['L', u + .8, d], ['Q', u + 1, d, u + 1, d - .2], ['L', u + 1, 0]);
    p.push(['L', L - r, 0], ['Q', L, 0, L, r], ['L', L, H - r], ['Q', L, H, L - r, H]);
    for (const [u, d] of top.reverse()) p.push(['L', u + 1, H], ['L', u + 1, H - d + .2], ['Q', u + 1, H - d, u + .8, H - d], ['L', u + .2, H - d], ['Q', u, H - d, u, H - d + .2], ['L', u, H]);
    p.push(['L', r, H], ['Q', 0, H, 0, H - r], ['L', 0, r], ['Q', 0, 0, r, 0]);
    return p;
  }
  function svg(i, m = false, f = false) {
    const H = 4 * ZS, y = v => +(H - v).toFixed(2);
    const d = outline(E.slots(i, m, f), H).map(c => c[0] + (c[0] === 'Q' ? `${c[1]} ${y(c[2])} ${c[3]} ${y(c[4])}` : `${c[1]} ${y(c[2])}`)).join('');
    return `<svg viewBox="0 0 ${E.LONG} ${H}" aria-hidden="true"><path d="${d}Z" fill="${METAL[E.KIND[i]]}"/></svg>`;
  }

  // ---- scene ----
  const cv = $('cv'), stage = $('stage');
  let ren;
  try { ren = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); }
  catch (e) { $('msg').textContent = '這個瀏覽器未開啟 WebGL，無法顯示立體畫面。請換一個瀏覽器再試。'; $('stat').textContent = ''; throw e; }
  ren.setPixelRatio(Math.min(devicePixelRatio, 2));
  ren.shadowMap.enabled = true; ren.shadowMap.type = T.PCFSoftShadowMap;
  ren.toneMapping = T.ACESFilmicToneMapping; ren.toneMappingExposure = 1.05;
  const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, -200, 400);
  { // a small softbox studio, so that the metal has something to reflect
    const room = new T.Scene(), pm = new T.PMREMGenerator(ren);
    room.background = new T.Color('#3a4038');
    for (const [x, y, z, w, h, c] of [[0, 9, 0, 12, 12, 5], [-9, 3, 3, 6, 10, 2.5], [8, 2, 8, 4, 10, 1.6]]) {
      const b = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c, c * .95, c * .84), side: T.DoubleSide }));
      b.position.set(x, y, z); b.lookAt(0, 0, 0); room.add(b);
    }
    scene.environment = pm.fromScene(room, .03).texture;
  }
  const sun = new T.DirectionalLight('#fff3da', 1.9);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
  scene.add(sun, sun.target);

  let mesh = [];
  const build = () => E.PLATES.map((s, i) => {
    const H = 4 * ZS, sh = new T.Shape(), b = .07, dz = .84;
    for (const c of outline(s, H)) c[0] === 'M' ? sh.moveTo(c[1], c[2]) : c[0] === 'L' ? sh.lineTo(c[1], c[2]) : sh.quadraticCurveTo(c[1], c[2], c[3], c[4]);
    const geo = new T.ExtrudeGeometry(sh, { depth: dz - 2 * b, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 5 });
    geo.translate(-E.LONG / 2, -H / 2, -(dz - 2 * b) / 2);
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color: METAL[E.KIND[i]], metalness: .5, roughness: .42, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }));
    m.castShadow = m.receiveShadow = true; m.userData = { i, flash: 0 };
    const line = new T.LineSegments(new T.EdgesGeometry(geo, 28), new T.LineBasicMaterial({ color: '#ffffff' }));
    line.visible = false; m.add(line); m.userData.line = line; m.visible = false; scene.add(m);
    return m;
  });
  const frame = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#d5b679', transparent: true, opacity: .45 })); scene.add(frame);
  function drawFrame() { // the target: a brass frame with the lanes marked
    const v = [], H = 4 * ZS, W = E.LONG, L = (a, b) => v.push(...a, ...b);
    for (const y of [0, H]) { L([0, y, 0], [W, y, 0]); L([W, y, 0], [W, y, W]); L([W, y, W], [0, y, W]); L([0, y, W], [0, y, 0]); }
    for (const [x, z] of [[0, 0], [W, 0], [W, W], [0, W]]) L([x, 0, z], [x, H, z]);
    for (let a = 1; a < W; a++) { L([a, 0, 0], [a, 0, W]); L([0, 0, a], [W, 0, a]); }
    const geo = new T.BufferGeometry(); frame.geometry.dispose(); frame.geometry = geo; geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  }
  const bad = new T.InstancedMesh(new T.BoxGeometry(1.04, ZS + .04, 1.04), new T.MeshBasicMaterial({ color: '#ff2a36', transparent: true, opacity: .75, depthTest: false }), 256);
  bad.count = 0; bad.frustumCulled = false; bad.renderOrder = 5; scene.add(bad);

  const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  function poseOf(q) {
    const c = q.ax ? [q.p[0] + .5, q.p[1] + E.LONG / 2] : [q.p[0] + E.LONG / 2, q.p[1] + .5];
    const r = new T.Quaternion().setFromAxisAngle(Y, q.ax ? -Math.PI / 2 : 0);
    if (q.m) r.multiply(new T.Quaternion().setFromAxisAngle(Y, Math.PI));
    if (q.f) r.multiply(new T.Quaternion().setFromAxisAngle(X, Math.PI));
    return { pos: new T.Vector3(c[0], (q.p[2] + 2) * ZS, c[1]), rot: r };
  }
  const HOME = { az: -.62, el: .58, zoom: 1 };
  const eye = { ...HOME }, look = { c: new T.Vector3(4.5, 4, 4.5), r: 10 }, aim = { c: look.c.clone(), r: 10 };
  const shown = () => demo ? demo.st : attract ? E.solved(0).st : g.st;
  function refit() { // keep the frame and every plate in the picture
    const b = g.won && !demo && !attract ? new T.Box3() : new T.Box3(new T.Vector3(0, 0, 0), new T.Vector3(E.LONG, 4 * ZS, E.LONG));
    for (const q of shown()) if (q) {
      const k = E.box(q);
      b.expandByPoint(new T.Vector3(k[0][0], k[2][0] * ZS, k[1][0])); b.expandByPoint(new T.Vector3(k[0][1] + 1, (k[2][1] + 1) * ZS, k[1][1] + 1));
    }
    const s = b.getBoundingSphere(new T.Sphere());
    aim.c.copy(s.center); aim.r = s.radius * .98;
  }
  function placeCam() {
    const w = stage.clientWidth || 1, h = stage.clientHeight || 1, k = look.r / eye.zoom / Math.min(1, w / h);
    cam.left = -k * w / h; cam.right = -cam.left; cam.top = k; cam.bottom = -k;
    const d = new T.Vector3(Math.sin(eye.az) * Math.cos(eye.el), Math.sin(eye.el), Math.cos(eye.az) * Math.cos(eye.el));
    const c = look.c.clone(); if (attract && innerWidth < 860) c.y -= k * .42;
    cam.position.copy(c).addScaledVector(d, 60); cam.lookAt(c); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const right = new T.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    if (attract && innerWidth >= 860) { cam.position.addScaledVector(right, k * w / h * .22); cam.updateMatrixWorld(); }
    sun.target.position.copy(look.c); sun.position.copy(look.c).addScaledVector(d, 26).addScaledVector(right, -22).addScaledVector(Y, 30);
  }
  let running = false, prev = 0;
  function tick(t) {
    const dt = Math.min(50, t - prev || 16), k = calm ? 1 : 1 - Math.exp(-dt / 55); prev = t;
    let busy = false;
    shown().forEach((q, i) => {
      const m = mesh[i]; if (!q) return;
      const p = poseOf(q);
      if (m.position.distanceTo(p.pos) > .01 || m.quaternion.angleTo(p.rot) > .01) { m.position.lerp(p.pos, k); m.quaternion.slerp(p.rot, k); busy = true; }
      else { m.position.copy(p.pos); m.quaternion.copy(p.rot); }
      if (m.userData.flash > 0) { m.userData.flash -= dt; busy = true; if (m.userData.flash <= 0) paint(); }
    });
    if (!drag && (look.c.distanceTo(aim.c) > .02 || Math.abs(look.r - aim.r) > .02)) { look.c.lerp(aim.c, k * .6); look.r += (aim.r - look.r) * k * .6; busy = true; }
    placeCam(); ren.render(scene, cam);
    if (busy) requestAnimationFrame(tick); else running = false;
  }
  const wake = () => { if (!running) { running = true; prev = performance.now(); requestAnimationFrame(tick); } };

  // ---- groups: plates that the player has tied together are picked and moved as one ----
  const team = i => (g.grp[i] ? g.st.map((q, j) => (q && g.grp[j] === g.grp[i] ? j : -1)).filter(j => j >= 0) : [i]);
  const whole = a => [...new Set(a.flatMap(team))].sort();
  const tied = () => sel.length > 1 && !!g.grp[sel[0]] && sel.every(i => g.grp[i] === g.grp[sel[0]]);
  const letter = n => String.fromCharCode(64 + n);
  const snap = () => JSON.stringify([g.st, g.grp]);
  function bind() {
    if (g.won || demo) return;
    if (tied()) { const l = letter(g.grp[sel[0]]); sel.forEach(i => { g.grp[i] = null; }); say(`已拆開 ${l} 組`); }
    else if (sel.length > 1) {
      let n = 1; while (g.grp.some((v, i) => v === n && !sel.includes(i))) n++;
      sel.forEach(i => { g.grp[i] = n; }); multi = false; say(`${names(sel)}已組成 ${letter(n)} 組，拖任何一塊都會一齊移動`);
    } else return say('先選兩塊或以上，再按「組合」');
    last = null; paint(); save();
  }

  // ---- what is on the screen follows the state ----
  function paint(snap) {
    const st = shown();
    st.forEach((q, i) => {
      const m = mesh[i], was = m.visible; m.visible = !!q;
      if (q && (!was || snap)) { const p = poseOf(q); m.position.copy(p.pos); m.quaternion.copy(p.rot); if (!was && !snap) m.position.y += 3; }
      const on = demo ? demo.sel.includes(i) : sel.includes(i), hot = m.userData.flash > 0;
      m.userData.line.visible = (on || hot) && !attract; m.userData.line.material.color.set(hot ? '#ff3b45' : '#ffffff');
      m.material.emissive.set(hot ? '#a01018' : on ? '#5c5340' : '#000000');
      m.material.color.set(attract ? METAL[0] : METAL[E.KIND[i]]);
    });
    const c = ghost() && !demo && !attract ? E.clashes(st) : [], mx = new T.Matrix4();
    bad.count = Math.min(c.length, 256);
    c.slice(0, 256).forEach((p, n) => bad.setMatrixAt(n, mx.makeTranslation(p[0] + .5, (p[2] + .5) * ZS, p[1] + .5)));
    bad.instanceMatrix.needsUpdate = true;
    frame.visible = !attract && !(g.won && !demo);
    $('tray').querySelectorAll('button').forEach((b, i) => {
      b.classList.toggle('on', !!g.st[i]); b.classList.toggle('sel', sel.includes(i));
      b.lastChild.textContent = g.grp[i] ? letter(g.grp[i]) : '';
      b.setAttribute('aria-label', `${i + 1} 號板，${g.st[i] ? '在桌上' : '未放'}${g.grp[i] ? `，${letter(g.grp[i])} 組` : ''}`);
    });
    const none = !sel.length || g.won;
    for (const id of ['bRot', 'bEnd', 'bFlip', 'bSide', 'bBack', 'bLink']) $(id).disabled = none;
    $('pad').querySelectorAll('button').forEach(b => { b.disabled = none; });
    $('bGroup').textContent = tied() ? '拆開組' : '組合'; $('bGroup').disabled = g.won || sel.length < 2;
    $('bUndo').disabled = !undo.length || g.won; $('bMulti').setAttribute('aria-pressed', multi);
    document.body.classList.toggle('showing', !!demo);
    stat(); wake();
  }
  const stat = () => { $('stat').textContent = demo ? '示範中' : `${clock(g.secs)}・${g.steps} 步`; $('lvl').textContent = attract ? '' : nice(g.level, g.mode); };
  const say = t => { $('msg').textContent = t; };
  function idle() {
    const n = E.placed(g.st).length, c = ghost() ? E.clashes(g.st).length : 0;
    say(g.won ? '完成' : !n ? '點一塊板放上桌' : c ? '紅色的位置互相撞住了' : !sel.length ? `已放 ${n} 塊，點板來選取` : `已選 ${names(sel)}${tied() ? `（${letter(g.grp[sel[0]])} 組）` : sel.length > 1 ? '，按「組合」可以綁在一起' : ''}`);
  }
  setInterval(() => { if (g.started && !g.won && !demo && !document.hidden && !document.querySelector('dialog[open]')) { g.secs++; stat(); if (g.secs % 5 === 0) save(); } }, 1000);

  // ---- changes to the game; every one goes through commit, so every one can be undone ----
  function remember(tag) {
    if (tag && tag === last) return;
    undo.push(snap()); if (undo.length > 400) undo.shift();
    g.steps++; last = tag;
  }
  function commit(st, tag) { remember(tag); g.st = st; after(); }
  function after() {
    refit(); idle(); paint(); save();
    const f = !g.won && E.finished(g.st); if (f) win(f);
  }
  function blocked(b) {
    b.forEach(i => { mesh[i].userData.flash = 420; });
    say(`被 ${names(b)}擋住`); paint();
  }
  const LIMIT = 26;
  function slide(dir) { // one cell; true when it moved
    const st = E.move(g.st, sel, dir);
    if (sel.some(i => st[i].p.some(v => Math.abs(v - 2) > LIMIT))) return false;
    const b = ghost() ? [] : E.blockers(g.st, sel, dir);
    if (b.length) { blocked(b); return false; }
    g.st = st; return true;
  }
  function step(dir) {
    if (!sel.length || g.won || demo) return;
    const was = snap(); if (!slide(dir)) return;
    const tag = sel + '>' + dir;
    if (tag !== last) { undo.push(was); g.steps++; last = tag; }
    after();
  }
  function add(i) {
    const st = g.st.slice(), on = E.placed(st).map(j => st[j]);
    const free = ax => E.LANES.find(l => !on.some(q => q.ax === ax && q.p[1 - ax] === l));
    const ax = free(0) ? 0 : 1, l = free(ax) || 1;
    st[i] = { ax, m: false, f: false, p: ax ? [l, 0, 0] : [0, l, 0] };
    sel = [i]; const crossing = !E.apart(st, sel);
    commit(!ghost() && crossing ? E.hover(st, sel, 1) : st);
    if (!ghost() && crossing) say(`${i + 1} 號板停在上面，向下滑入去試試`);
  }
  // A plate that can be pulled clear may be handled freely; one that cannot has to be worked loose first.
  function loose(what) {
    if (!sel.length || g.won || demo) return false;
    if (ghost() || E.isFree(g.st, sel)) return true;
    say(`${names(sel)}還扣住，先抽出來才可以${what}`);
    E.linked(g.st, sel).forEach(i => { if (!sel.includes(i)) mesh[i].userData.flash = 420; }); paint();
    return false;
  }
  function turn(kind) {
    if (!loose('轉向')) return;
    const was = E.apart(g.st, sel); let st = E.turn(g.st, sel, kind);
    if (!ghost() && !(was && E.apart(st, sel))) st = E.hover(st, sel, 1);
    commit(st);
  }
  function side() {
    if (!loose('搬走')) return;
    const rest = E.placed(g.st).filter(j => !sel.includes(j)); if (!rest.length) return;
    const top = Math.min(...sel.map(i => g.st[i].p[2])) > Math.max(...rest.map(j => g.st[j].p[2])) + 3;
    commit(E.hover(g.st, sel, top ? -1 : 1));
  }
  function back() { if (loose('收回')) { const s = sel; sel = []; remember(); s.forEach(i => { g.grp[i] = null; }); g.st = g.st.map((q, i) => (s.includes(i) ? null : q)); after(); } }
  function undoOne() {
    if (!undo.length || g.won || demo) return;
    const [st, grp] = JSON.parse(undo.pop()); // groups stay as they are, but a plate that comes back rejoins its own
    g.grp = g.grp.map((v, i) => (!st[i] ? null : g.st[i] ? v : grp[i])); g.st = st; sel = sel.filter(i => g.st[i]); last = null; g.steps++; after();
  }
  function pick(i) {
    if (g.won || demo) return;
    if (!g.st[i]) return add(i);
    const t = team(i); sel = !multi ? t : sel.includes(i) ? sel.filter(j => !t.includes(j)) : whole([...sel, i]);
    last = null; idle(); paint();
  }
  function linkAll() { if (sel.length) { sel = whole(E.linked(g.st, sel)); last = null; idle(); paint(); if (sel.length === 1) say(`${names(sel)}沒有扣住其他板`); } }
  // Put a level's plates on the table: its rules, its shapes and its buttons.
  function load(level) {
    E = Engines.make(level); steps = E.buildSteps(0);
    for (const m of mesh) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.userData.line.geometry.dispose(); m.userData.line.material.dispose(); }
    mesh = build(); drawFrame();
    $('name').textContent = E.SIZE === 3 ? '六板鎖' : '八板鎖';
    $('tray').className = 'n' + E.COUNT;
    $('tray').innerHTML = E.PLATES.map((_, i) => `<button id="t${i}">${svg(i)}<span>${i + 1}</span><em></em></button>`).join('');
    E.PLATES.forEach((_, i) => { $('t' + i).onclick = () => pick(i); });
  }
  function fresh(level, mode) {
    clearTimeout(demoTimer); demo = null; sel = [];
    if (level !== E.level) load(level);
    g = { level, mode, st: empty(), grp: empty(), steps: 0, secs: 0, hinted: 0, won: false, started: true };
    undo = []; multi = false; last = null; attract = false; $('out').innerHTML = '';
    refit(); look.c.copy(aim.c); look.r = aim.r; idle(); paint(); save();
  }

  // ---- finishing ----
  function win(f) {
    g.won = true; sel = []; refit();
    const mode = nice(g.level, g.mode), real = E.fits === E.builds || E.SOLUTIONS.some((_, n) => { const s = E.solved(n).st; return E.layoutOf(s, E.finished(s)) === E.layoutOf(g.st, f); });
    const old = best[slot()], rec = !g.hinted && (!old || g.secs < old); if (rec) best[slot()] = g.secs;
    $('winP').textContent = `${mode}，用時 ${clock(g.secs)}，${g.steps} 步。` + (rec ? '這是你的最佳時間。' : best[slot()] ? `你的最佳時間是 ${clock(best[slot()])}。` : '')
      + (ghost() ? (real ? '這個排法真的組得起來，關掉穿透，試試把它滑進去。' : '不過這個排法放得下，卻滑不進去。關掉穿透後要找另外的排法。') : '');
    let url = ''; try { if (self === top && location.protocol === 'https:') url = '\n' + location.href.split('#')[0]; } catch (e) { /* framed */ }
    $('share').value = `${$('name').textContent}（${mode}）\n${clock(g.secs)}・${g.steps} 步${g.hinted ? '・用過提示' : ''}，到你了${url}`;
    const nx = ORDER[ORDER.indexOf(g.level) + 1]; $('bNext').hidden = !nx || ghost(); if (nx) $('bNext').textContent = `挑戰 ${nice(nx)}`;
    paint(); save(); say('完成'); setTimeout(() => { if (g.won) $('win').showModal(); }, calm ? 0 : 900);
  }

  // ---- hints and the demonstration ----
  function hint(n) {
    g.hinted = Math.max(g.hinted, n); save();
    const { st, who } = E.solved(0), R = who.slice(0, E.SIZE), C = who.slice(E.SIZE), set = L => `<div class="set" style="--n:${E.SIZE}">${L.map(cell).join('')}</div>`, lanes = n > 1 ? `，由第 1 格到第 ${E.SIZE} 格` : '';
    if (n === 3) return startDemo();
    const cell = i => `<div>${n > 1 ? svg(i, st[i].m, st[i].f) : svg(i)}${i + 1} 號</div>`;
    $('out').innerHTML = `<h3>一個方向${lanes}</h3>${set(R)}<h3>另一個方向${lanes}</h3>${set(C)}`
      + (n > 1 ? '<p>圖中左邊是對方第 1 格那邊。</p>' : new Set(E.KIND).size < E.COUNT ? '<p>同色的兩塊完全一樣，可以對調。</p>' : '') + (E.builds > 1 ? `<p>這是 ${E.builds} 種組法的其中一種。</p>` : '');
  }
  function startDemo() {
    $('hint').close(); demo = { n: 0, st: empty(), sel: [] }; showDemo(0); refit(); look.c.copy(aim.c); look.r = aim.r; paint(true);
  }
  function dirWord(d) { return d === 4 ? '向上' : d === 5 ? '向下' : '橫向'; }
  function showDemo(n) {
    clearTimeout(demoTimer);
    const fwd = n === demo.n + 1, s = steps[n - 1]; demo.n = n; demo.sel = s ? s.sel : [];
    const end = () => { if (!demo) return; demo.st = s ? s.to : empty(); refit(); paint(!fwd); };
    if (fwd && s.enters) { demo.st = s.from; refit(); paint(); demoTimer = setTimeout(end, calm ? 0 : 650); } else end();
    $('demoText').textContent = !s ? `共 ${steps.length} 步，由空桌開始。` : `第 ${n}／${steps.length} 步：${names(s.sel)}${dirWord(s.dir)}滑${s.enters ? '入' : ` ${s.n} 格`}${n === steps.length ? '，完成。' : '。'}`;
    $('dPrev').disabled = n === 0; $('dNext').disabled = n === steps.length; say('');
  }
  function quitDemo() { clearTimeout(demoTimer); demo = null; refit(); idle(); paint(true); }

  // ---- pointer: drag a plate to slide it, drag the table to look around ----
  const ray = new T.Raycaster(), pts = new Map();
  let drag = null, pinch = 0;
  function at(e) {
    const r = cv.getBoundingClientRect();
    const solid = mesh.filter(m => m.visible);
    for (const [dx, dy] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) { // a finger that just misses still counts
      ray.setFromCamera(new T.Vector2((e.clientX + dx - r.left) / r.width * 2 - 1, 1 - (e.clientY + dy - r.top) / r.height * 2), cam);
      const hit = ray.intersectObjects(solid, false)[0]; if (hit) return hit.object.userData.i;
    }
    return -1;
  }
  function onScreen(dir) { // how far one cell in this direction goes, in pixels
    const d = E.DIRS[dir], a = new T.Vector3(0, 0, 0).project(cam), b = new T.Vector3(d[0], d[2] * ZS, d[1]).project(cam);
    return [(b.x - a.x) * stage.clientWidth / 2, (a.y - b.y) * stage.clientHeight / 2];
  }
  cv.addEventListener('pointerdown', e => {
    if (attract) return;
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); if (drag && drag.moved) after(); drag = null; return; }
    const i = demo || g.won ? -1 : at(e);
    drag = { i, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, dir: -1 };
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      eye.zoom = Math.max(.5, Math.min(4, eye.zoom * d / (pinch || d))); pinch = d; wake(); return;
    }
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7) return;
    if (drag.i < 0) {
      drag.moved = true; eye.az -= (e.clientX - drag.x) * .008; eye.el = Math.max(-1.45, Math.min(1.45, eye.el + (e.clientY - drag.y) * .008));
      drag.x = e.clientX; drag.y = e.clientY; labelPad(); wake(); return;
    }
    if (!drag.moved) { drag.moved = true; drag.was = snap(); if (!sel.includes(drag.i)) sel = whole(multi ? [...sel, drag.i] : [drag.i]); idle(); paint(); }
    for (let n = 0; n < 12; n++) {
      const vx = e.clientX - drag.x, vy = e.clientY - drag.y, len = Math.hypot(vx, vy); let top = 0, dir = -1;
      for (let d = 0; d < 6; d++) {
        const s = onScreen(d), L = Math.hypot(...s); if (L < 4) continue;
        const c = (vx * s[0] + vy * s[1]) / L / (len || 1) + (d === drag.dir ? .12 : 0); if (c > top) { top = c; dir = d; }
      }
      if (dir < 0) break;
      const s = onScreen(dir), go = (vx * s[0] + vy * s[1]) / (s[0] ** 2 + s[1] ** 2);
      if (go < .6) break;
      if (!slide(dir)) { drag.stuck = $('msg').textContent; drag.x = e.clientX - s[0] * .55; drag.y = e.clientY - s[1] * .55; break; }
      drag.stuck = ''; drag.dir = dir; drag.x += s[0]; drag.y += s[1]; idle(); paint();
    }
  });
  function drop(e) {
    pts.delete(e.pointerId); const d = drag; drag = null; if (!d) return;
    if (d.was && d.was !== snap()) { undo.push(d.was); g.steps++; last = null; after(); if (d.stuck && !g.won) say(d.stuck); return; }
    if (!d.moved && e.type === 'pointerup' && !demo) { if (d.i >= 0) pick(d.i); else if (!multi) { sel = []; idle(); paint(); } }
    wake();
  }
  cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop);
  cv.addEventListener('wheel', e => { e.preventDefault(); eye.zoom = Math.max(.5, Math.min(4, eye.zoom * Math.exp(-e.deltaY * .0012))); wake(); }, { passive: false });

  // ---- buttons ----
  // Four arrows follow the view: each always slides the way it points.
  const PAD = [['左上', -1, -1], ['上', 0, 0, 4], ['右上', 1, -1], ['左下', -1, 1], ['下', 0, 0, 5], ['右下', 1, 1]];
  const flat = [0, 1, 2, 3];
  function dirOf(b) {
    if (b[3]) return b[3];
    const ang = d => { const [x, z] = [E.DIRS[d][0], E.DIRS[d][1]]; return Math.atan2(-x * Math.sin(eye.az) - z * Math.cos(eye.az), x * Math.cos(eye.az) - z * Math.sin(eye.az)); };
    const want = Math.atan2(-b[2], b[1]), off = d => { const o = Math.abs(ang(d) - want) % (2 * Math.PI); return Math.min(o, 2 * Math.PI - o); };
    return flat.slice().sort((p, q) => off(p) - off(q))[0];
  }
  $('pad').innerHTML = PAD.map((b, n) => `<button id="p${n}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg></button>`).join('');
  function labelPad() {
    PAD.forEach((b, n) => {
      const s = onScreen(dirOf(b)), el = $('p' + n);
      el.firstChild.style.transform = `rotate(${b[3] ? (b[3] === 4 ? -90 : 90) : Math.atan2(s[1], s[0]) * 180 / Math.PI}deg)`; el.setAttribute('aria-label', `向${b[0]}移一格`);
    });
  }
  PAD.forEach((b, n) => { $('p' + n).onclick = () => step(dirOf(b)); });
  const on = (id, f) => { $(id).onclick = f; };
  on('bRot', () => turn('rot')); on('bEnd', () => turn('end')); on('bFlip', () => turn('flip')); on('bSide', side);
  on('bMulti', () => { multi = !multi; if (!multi && !tied()) sel = whole(sel.slice(-1)); paint(); say(multi ? '多選：逐塊點，加入或移除' : '已關閉多選'); });
  on('bLink', linkAll); on('bGroup', bind); on('bBack', back); on('bUndo', undoOne);
  on('view', () => { Object.assign(eye, HOME); refit(); placeCam(); labelPad(); wake(); });
  on('bHint', () => { if (!demo) $('hint').showModal(); });
  on('bMenu', () => { if (demo) quitDemo(); $('goBack').hidden = !g.started || g.won; menu(); $('start').showModal(); });
  function menu() {
    const m = $('ghostOn').getAttribute('aria-pressed') === 'true' ? 'ghost' : 'real', want = ORDER.find(l => !best[l + ':real']) || 'big';
    ORDER.forEach(l => {
      const b = best[l + ':' + m];
      $('lv-' + l).className = l === want ? 'go' : '';
      $('lv-' + l).querySelector('small').textContent = b !== undefined ? `最佳 ${clock(b)}` : { easy: '新手先玩', adv: '要動腦筋', exp: '非常難', big: '八塊板，更複雜' }[l];
    });
  }
  ORDER.forEach(l => on('lv-' + l, () => { $('start').close(); fresh(l, $('ghostOn').getAttribute('aria-pressed') === 'true' ? 'ghost' : 'real'); }));
  on('ghostOn', () => { $('ghostOn').setAttribute('aria-pressed', $('ghostOn').getAttribute('aria-pressed') !== 'true'); menu(); });
  on('bNext', () => { $('win').close(); fresh(ORDER[ORDER.indexOf(g.level) + 1], 'real'); });
  on('goBack', () => { attract = false; $('start').close(); refit(); idle(); paint(true); });
  on('goHelp', () => $('help').showModal());
  on('h1', () => hint(1)); on('h2', () => hint(2)); on('h3', () => hint(3));
  on('dPrev', () => showDemo(demo.n - 1)); on('dNext', () => showDemo(demo.n + 1)); on('dQuit', quitDemo);
  on('bAgain', () => { $('win').close(); fresh(g.level, g.mode); });
  on('bCopy', async () => {
    try { await navigator.clipboard.writeText($('share').value); $('bCopy').textContent = '已複製'; }
    catch (e) { $('share').select(); $('bCopy').textContent = '請手動複製上面的文字'; }
    setTimeout(() => { $('bCopy').textContent = '複製成績給朋友'; }, 2000);
  });
  document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
  $('start').addEventListener('cancel', e => { if (!g.started || g.won) e.preventDefault(); else if (attract) { attract = false; refit(); idle(); paint(true); } });
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (demo) { if (k === 'arrowright' && !$('dNext').disabled) showDemo(demo.n + 1); if (k === 'arrowleft' && demo.n) showDemo(demo.n - 1); return; }
    const m = { arrowup: 2, arrowdown: 3, arrowleft: 0, arrowright: 5, w: 1, s: 4 };
    if (k in m) { e.preventDefault(); return step(dirOf(PAD[m[k]])); }
    if (k >= '1' && k <= String(E.COUNT)) return pick(k - 1);
    ({ r: () => turn('rot'), e: () => turn('end'), f: () => turn('flip'), g: bind, z: undoOne, delete: back, backspace: back }[k] || (() => {}))();
  });
  $('crosses').innerHTML = [[[3, -1], '一上一下，深度加起來夠 4 格：扣得齊平'], [[2, -1], '加起來不夠 4 格：會凸出來'], [[2, 2], '坑口同一個方向：扣不到']].map(([[a, b], t], n) => {
    const top = a, low = Math.abs(b), bar = (x, y, h, c) => `<rect x="${x}" y="${y}" width="14" height="${h}" fill="${c}"/>`;
    const plate = (x, d, c) => bar(x, 4, 40, '#3c453a') + (d > 0 ? bar(x, 4 + d * 10, 40 - d * 10, c) : bar(x, 4, 40 + d * 10, c));
    return `<svg viewBox="0 0 92 48" aria-hidden="true">${plate(14, a, METAL[0])}${plate(38, b, METAL[2])}<path d="${n ? 'M66 18l14 14M80 18L66 32' : 'M64 26l6 7 12-16'}" fill="none" stroke="${n ? '#ff5a62' : '#cfe3b8'}" stroke-width="4" stroke-linecap="round"/></svg><span>${t}</span>`;
  }).join('');

  // ---- start ----
  function resize() { ren.setSize(stage.clientWidth, stage.clientHeight, false); placeCam(); wake(); }
  const sizer = new ResizeObserver(resize); sizer.observe(stage);
  load(g.level); attract = !g.started || g.won; refit(); look.c.copy(aim.c); look.r = aim.r;
  resize(); labelPad(); idle(); paint(true);
  if (attract) { say(''); menu(); $('start').showModal(); }
  window.Game = { get state() { return g; }, get E() { return E; }, onScreen, at, get sel() { return sel; }, get still() { return !running; } }; // for the browser test
}
