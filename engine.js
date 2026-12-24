// Rules of the puzzle, with no drawing code. Works in the browser (window.Engines) and in Node.
// Engines.make(level) gives the rules for one level: size n means n plates each way, n slots in each.
//
// Every plate is a grid of cells: 2n + 1 long, 1 thick, 4 high. The slots sit at u = 1, 3, 5, ...
// A slot is a signed depth in quarters of the plate's height: +3 opens at the top, -3 at the bottom.
//
// A pose is {ax, m, f, p}: ax 0 lies along x, 1 along y; m = turned end for end; f = upside down;
// p = [x, y, z] of the lowest corner. A plate still in the tray has the pose null.
(function (root) {
  'use strict';
  // fits: layouts whose slots all match, counted without turned copies of the same block.
  // builds: how many of those can really be put together by straight slides. Both come from a full search.
  // A solution's steps take the block apart: [places (rows first, then columns), direction, cells or 0 = all the way out].
  const LEVELS = {
    easy: { size: 3, name: '初級', fits: 10, builds: 10,
      plates: [[-3, -3, -3], [-3, -2, -3], [-3, -2, -2], [-3, -2, -1], [-2, 2, -2], [-2, 2, -1]],
      solutions: [{ rows: [[-3, -3, -3], [-2, 2, -2], [-3, -2, -3]], cols: [[1, 2, 3], [1, -2, 2], [2, 2, 3]],
        steps: [[[0], 4, 0], [[2], 4, 0], [[4], 4, 0], [[1], 4, 0], [[3], 4, 0]] }] },
    adv: { size: 3, name: '進階', fits: 22, builds: 1,
      plates: [[-3, -3, 2], [-3, -3, 3], [-3, -1, 3], [-3, 3, -1], [-2, 1, -1], [-2, 2, -2]],
      solutions: [{ rows: [[-3, -3, 2], [3, 3, -3], [1, -1, 2]], cols: [[3, -1, -3], [1, -3, 3], [-2, 2, -2]],
        steps: [[[0, 3, 5], 4, 1], [[1, 3, 5], 4, 2], [[1, 2, 4, 5], 2, 0], [[2], 4, 1], [[2], 0, 0], [[4], 4, 0], [[1], 4, 0], [[0], 4, 0]] }] },
    exp: { size: 3, name: '專家', fits: 75, builds: 1,
      plates: [[-3, -3, 2], [-3, -3, 2], [-3, -2, 2], [-3, -2, 3], [-2, 2, 1], [-2, 3, 1]],
      solutions: [{ rows: [[-3, -3, 2], [-2, 2, 1], [3, 2, -3]], cols: [[1, 3, -2], [2, -2, -3], [-3, -3, 2]],
        steps: [[[2], 4, 1], [[0, 4, 5], 4, 2], [[1, 4], 4, 1], [[1], 0, 0], [[0], 4, 1], [[3], 4, 2], [[3], 2, 0], [[2], 4, 2], [[0, 2, 5], 4, 1], [[2, 4], 2, 0], [[4], 4, 0], [[5], 4, 0]] }] },
    big: { size: 4, name: '原版', fits: 188, builds: 2,
      plates: [[-3, 3, -2, 2], [-3, 3, -2, 2], [-3, 2, 2, 2], [-3, 2, 2, 2], [-3, -2, 3, 2], [-3, -2, 3, 2], [-3, -1, -2, 1], [-3, 3, 2, 2]],
      solutions: [
    { rows: [[-3, -2, 3, 2], [3, -3, -2, -2], [-2, -2, -2, 3], [2, 3, -2, -3]],
      cols: [[3, -3, 2, -2], [3, 1, 2, -1], [-3, 2, 2, 2], [-2, 2, -3, 3]],
      steps: [[[1, 2], 4, 1], [[1, 2, 5], 4, 1], [[1, 2, 4, 7], 4, 2], [[0, 1, 2, 3, 4, 5, 7], 4, 2],
        [[2, 3, 7], 2, 0], [[3], 4, 0], [[7], 4, 0], [[0, 1, 4, 6], 4, 0], [[6], 4, 3], [[6], 0, 0], [[0], 4, 0], [[4], 4, 0]] },
    { rows: [[-3, -2, 3, 2], [1, -2, -1, -3], [-2, -2, -2, 3], [2, 3, -2, -3]],
      cols: [[3, -3, 2, -2], [2, 2, 2, -3], [-3, 3, 2, 2], [-2, 2, -3, 3]],
      steps: [[[2], 4, 2], [[2, 4, 7], 4, 1], [[1, 2, 4, 7], 4, 1], [[0, 1, 2, 3, 4, 7], 4, 2], [[0, 4, 6], 0, 4],
        [[6], 4, 0], [[1, 2, 3, 5, 7], 0, 0], [[1], 4, 0], [[5], 4, 3], [[2, 3, 7], 0, 0], [[3], 4, 0], [[7], 4, 0], [[0], 4, 0]] },
      ] },
  };
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const FAR = 40;

  function make(level) {
  const { size: SIZE, plates: PLATES, solutions: SOLUTIONS } = LEVELS[level];
  const COUNT = 2 * SIZE, END = 2 * SIZE, LONG = END + 1, ALL = PLATES.map((_, i) => i);
  const LANES = Array.from({ length: SIZE }, (_, k) => 2 * k + 1);
  const shape = s => [s, s.slice().reverse()].flatMap(t => [String(t), String(t.map(v => -v))]).sort()[0];
  const kinds = [...new Set(PLATES.map(shape))], KIND = PLATES.map(p => kinds.indexOf(shape(p))); // plates of one kind are identical

  function slots(i, m, f) {
    const s = PLATES[i].map(v => (f ? -v : v));
    return m ? s.reverse() : s;
  }
  const cache = {};
  function cells(i, q) {
    const k = i + '|' + q.ax + (q.m ? 1 : 0) + (q.f ? 1 : 0);
    if (cache[k]) return cache[k];
    const s = slots(i, q.m, q.f), out = [];
    for (let u = 0; u < LONG; u++) for (let z = 0; z < 4; z++) {
      if (u & 1) { const d = s[u >> 1]; if (d > 0 ? z >= 4 - d : z < -d) continue; }
      out.push(q.ax ? [0, u, z] : [u, 0, z]);
    }
    return (cache[k] = out);
  }
  function solid(i, q, x, y, z) { // is the cell filled by plate i in pose q?
    const u = q.ax ? y - q.p[1] : x - q.p[0], w = q.ax ? x - q.p[0] : y - q.p[1];
    z -= q.p[2];
    if (w !== 0 || u < 0 || u > END || z < 0 || z > 3) return false;
    if (!(u & 1)) return true;
    const d = slots(i, q.m, q.f)[u >> 1];
    return d > 0 ? z < 4 - d : z >= -d;
  }
  function overlap(i, a, j, b) { // list of cells shared by the two plates
    const A = box(a), B = box(b);
    for (let k = 0; k < 3; k++) if (A[k][0] > B[k][1] || B[k][0] > A[k][1]) return [];
    const out = [];
    for (const c of cells(i, a)) {
      const x = c[0] + a.p[0], y = c[1] + a.p[1], z = c[2] + a.p[2];
      if (solid(j, b, x, y, z)) out.push([x, y, z]);
    }
    return out;
  }
  function box(q) {
    const [x, y, z] = q.p;
    return [[x, x + (q.ax ? 0 : END)], [y, y + (q.ax ? END : 0)], [z, z + 3]];
  }
  const touch = (a, b) => { const A = box(a), B = box(b); return A.every((r, k) => r[0] <= B[k][1] && B[k][0] <= r[1]); };
  const shift = (q, d, n) => ({ ...q, p: q.p.map((v, k) => v + d[k] * n) });
  const placed = st => st.map((q, i) => (q ? i : -1)).filter(i => i >= 0);

  // Which plates stop the group from moving one cell? An empty list means that it can move.
  function blockers(st, sel, dir) {
    const out = [];
    for (const j of placed(st)) if (!sel.includes(j) &&
      sel.some(i => overlap(i, shift(st[i], DIRS[dir], 1), j, st[j]).length)) out.push(j);
    return out;
  }
  function move(st, sel, dir, n = 1) {
    return st.map((q, i) => (sel.includes(i) ? shift(q, DIRS[dir], n) : q));
  }
  // The group can be pulled clear of everything else in one straight line.
  function isFree(st, sel) {
    return DIRS.some((_, d) => {
      let s = st;
      for (let n = 0; n < FAR; n++) { if (blockers(s, sel, d).length) return false; s = move(s, sel, d); }
      return true;
    });
  }
  function clashes(st) {
    const out = [], on = placed(st);
    on.forEach((i, a) => on.slice(a + 1).forEach(j => out.push(...overlap(i, st[i], j, st[j]))));
    return out;
  }
  // Everything interlocked with the given plates, directly or through others.
  function linked(st, sel) {
    const got = new Set(sel), todo = [...sel];
    while (todo.length) {
      const i = todo.pop();
      for (const j of placed(st)) if (!got.has(j) && touch(st[i], st[j])) { got.add(j); todo.push(j); }
    }
    return [...got].sort();
  }
  // Rigid turns of a group. kind: 'rot' = quarter turn, 'end' = half turn, 'flip' = upside down.
  function turn(st, sel, kind) {
    const out = st.slice(), qs = sel.map(i => st[i]);
    if (sel.length === 1) {
      const q = qs[0], [x, y, z] = q.p;
      out[sel[0]] = kind === 'rot' ? { ...q, ax: 1 - q.ax, p: [y, x, z] }
        : kind === 'end' ? { ...q, m: !q.m } : { ...q, f: !q.f };
      return out;
    }
    const a0 = qs.find(q => !q.ax), a1 = qs.find(q => q.ax);
    const near = v => (v >= 0 && v <= END ? 0 : v - 1);
    const tx = a0 ? a0.p[0] : near(Math.min(...qs.map(q => q.p[0])));
    const ty = a1 ? a1.p[1] : near(Math.min(...qs.map(q => q.p[1])));
    const zs = qs.map(q => q.p[2]), zz = Math.min(...zs) + Math.max(...zs);
    sel.forEach((i, n) => {
      const q = qs[n], x = q.p[0] - tx, y = q.p[1] - ty, z = q.p[2];
      let r;
      if (kind === 'rot') r = q.ax ? { ax: 0, m: !q.m, f: q.f, p: [-y, x, z] } : { ax: 1, m: q.m, f: q.f, p: [END - y, x, z] };
      else if (kind === 'end') r = { ...q, m: !q.m, p: q.ax ? [END - x, -y, z] : [-x, END - y, z] };
      else r = q.ax ? { ...q, m: !q.m, f: !q.f, p: [x, -y, zz - z] } : { ...q, f: !q.f, p: [x, END - y, zz - z] };
      r.p = [r.p[0] + tx, r.p[1] + ty, r.p[2]];
      out[i] = r;
    });
    return out;
  }
  // Put the group just above (side 1) or just below (side -1) all the other plates.
  function hover(st, sel, side) {
    const rest = placed(st).filter(j => !sel.includes(j));
    if (!rest.length) return st;
    const z = sel.map(i => st[i].p[2]), o = rest.map(j => st[j].p[2]);
    const d = side > 0 ? Math.max(...o) + 5 - Math.min(...z) : Math.min(...o) - 5 - Math.max(...z);
    return move(st, sel, 4, d);
  }
  const apart = (st, sel) => placed(st).every(j => sel.includes(j) || sel.every(i => !touch(st[i], st[j])));

  // The finished block, wherever it stands. Returns {rows, cols} of plate numbers, or null.
  function finished(st) {
    if (st.some(q => !q)) return null;
    const R = ALL.filter(i => !st[i].ax), C = ALL.filter(i => st[i].ax);
    if (R.length !== SIZE) return null;
    const [X, z] = [st[R[0]].p[0], st[0].p[2]], Y = st[C[0]].p[1];
    if (st.some(q => q.p[2] !== z) || R.some(i => st[i].p[0] !== X) || C.some(i => st[i].p[1] !== Y)) return null;
    R.sort((i, j) => st[i].p[1] - st[j].p[1]); C.sort((i, j) => st[i].p[0] - st[j].p[0]);
    if (R.some((i, n) => st[i].p[1] !== Y + 2 * n + 1) || C.some((i, n) => st[i].p[0] !== X + 2 * n + 1)) return null;
    return clashes(st).length ? null : { rows: R, cols: C };
  }
  // One name for all 16 ways to hold the same block.
  function canon(rows, cols) {
    const rev = s => s.slice().reverse(), neg = M => M.map(s => s.map(v => -v)), all = [];
    for (const [A, B] of [[rows, cols], [cols, rows]])
      for (const [a, b] of [[A, B], [rev(A), B.map(rev)]])
        for (const [c, d] of [[a, b], [a.map(rev), rev(b)]])
          for (const [e, g] of [[c, d], [neg(c), neg(d)]]) all.push(JSON.stringify([e, g]));
    return all.sort()[0];
  }
  const layoutOf = (st, fin) => canon(...[fin.rows, fin.cols].map(L => L.map(i => slots(i, st[i].m, st[i].f))));

  function solved(n) { // the finished block of solution n as a state, plus which plate fills each place
    const sol = SOLUTIONS[n], st = Array(COUNT).fill(null), who = [];
    [...sol.rows, ...sol.cols].forEach((want, k) => {
      const key = String(want);
      find: for (let i = 0; i < COUNT; i++) if (!st[i]) for (const f of [false, true]) for (const m of [false, true])
        if (String(slots(i, m, f)) === key) {
          const l = 2 * (k % SIZE) + 1;
          st[i] = { ax: k < SIZE ? 0 : 1, m, f, p: k < SIZE ? [0, l, 0] : [l, 0, 0] };
          who[k] = i; break find;
        }
    });
    return { st, who };
  }
  // Frames that build solution n from an empty table: {sel, dir, n, from, to}; from and to are states.
  function buildSteps(n) {
    let { st, who } = solved(n);
    let groups = [ALL.slice()];
    const out = [];
    for (const [places, dir, dist] of SOLUTIONS[n].steps) {
      const sel = places.map(k => who[k]).sort(), far = dir === 4 ? 8 : 12, after = move(st, sel, dir, dist || far);
      let next = after;
      if (!dist) {
        const g = groups.find(x => x.includes(sel[0])), rest = g.filter(i => !sel.includes(i));
        groups = groups.filter(x => x !== g).concat([sel, rest]);
        const gone = [sel, rest].filter(x => x.length === 1).flat();
        next = after.map((q, i) => (gone.includes(i) ? null : q));
      }
      out.push({ sel, dir: dir ^ 1, n: dist || far, enters: !dist, from: after, to: st });
      st = next;
    }
    return out.reverse();
  }

  return { ...LEVELS[level], level, SIZE, COUNT, LONG, LANES, PLATES, KIND, DIRS, SOLUTIONS, slots, box, touch, placed, blockers, move, isFree, clashes, linked,
    turn, hover, apart, finished, canon, layoutOf, solved, buildSteps };
  }

  root.Engines = { LEVELS, make };
  if (typeof module !== 'undefined') module.exports = root.Engines;
})(typeof window !== 'undefined' ? window : globalThis);
