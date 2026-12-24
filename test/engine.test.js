// node test/engine.test.js
const assert = require('assert'), Engines = require('../engine.js');
let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;

// How many ways fit? Only for the small levels; the big one takes too long here.
function fits(E) {
  const names = new Set(), n = E.SIZE, turns = E.PLATES.map((_, i) => [[0, 0], [0, 1], [1, 0], [1, 1]].map(([m, f]) => E.slots(i, m, f)));
  const match = (a, b) => a * b < 0 && Math.abs(a) + Math.abs(b) >= 4;
  const cols = (R, C, left) => {
    if (C.length === n) return names.add(E.canon(R, C));
    for (const i of left) for (const s of turns[i]) if (R.every((r, k) => match(r[C.length], s[k]))) cols(R, [...C, s], left.filter(j => j !== i));
  };
  const rows = (R, left) => { if (R.length === n) return cols(R, [], left); for (const i of left) for (const s of turns[i]) rows([...R, s], left.filter(j => j !== i)); };
  rows([], E.PLATES.map((_, i) => i));
  return names.size;
}

for (const level of Object.keys(Engines.LEVELS)) {
const E = Engines.make(level);
if (E.SIZE === 3) assert.equal(fits(E), E.fits);
for (const n of E.SOLUTIONS.keys()) {
  const { st } = E.solved(n);
  assert.equal(E.clashes(st).length, 0);
  assert(E.finished(st));
  assert(!E.finished(E.move(st, [0], 4)));
  // In a level with false layouts, some plate is locked in.
  if (E.builds < E.fits) assert(E.PLATES.some((_, i) => !E.isFree(st, [i])));
  // Replay the building steps one cell at a time through the same check that the player gets.
  for (const s of E.buildSteps(n)) {
    let q = s.from; assert.equal(E.clashes(q).length, 0); if (s.enters) assert(E.apart(q, s.sel));
    for (let k = 0; k < s.n; k++) { assert.deepEqual(E.blockers(q, s.sel, s.dir), []); q = E.move(q, s.sel, s.dir); }
    assert.deepEqual(q, s.to);
  }
  // Rigid turns of the whole block keep it finished and keep its name.
  const name = E.layoutOf(st, E.finished(st)), all = E.PLATES.map((_, i) => i);
  let t = st;
  for (let k = 0; k < 60; k++) {
    t = E.turn(t, all, ['rot', 'end', 'flip'][rnd(3)]); t = E.move(t, all, rnd(6), rnd(5));
    const f = E.finished(t); assert(f, 'turn broke the block'); assert.equal(E.layoutOf(t, f), name);
  }
}
// Turning an interlocked group never makes its plates run into each other; four quarter turns undo themselves.
const part = E.buildSteps(0).slice(-2)[0].to, on = E.placed(part);
let g = part; for (let k = 0; k < 4; k++) { g = E.turn(g, on, 'rot'); assert.equal(E.clashes(g).length, 0); }
assert.deepEqual(g, part);
assert.deepEqual(E.turn(E.turn(part, on, 'flip'), on, 'flip'), part);
console.log(level, 'passed');
}
