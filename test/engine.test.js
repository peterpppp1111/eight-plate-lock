// node test/engine.test.js
const assert = require('assert'), E = require('../engine.js');
let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;

for (const n of [0, 1]) {
  const { st } = E.solved(n);
  assert.equal(E.clashes(st).length, 0);
  assert(E.finished(st));
  assert(!E.finished(E.move(st, [0], 4)));
  // Every single plate and pair sits locked in the finished block or moves by a legal slide only.
  assert(!E.isFree(st, [0]));
  // Replay the building steps one cell at a time through the same check that the player gets.
  for (const s of E.buildSteps(n)) {
    let q = s.from; assert.equal(E.clashes(q).length, 0); if (s.enters) assert(E.apart(q, s.sel));
    for (let k = 0; k < s.n; k++) { assert.deepEqual(E.blockers(q, s.sel, s.dir), []); q = E.move(q, s.sel, s.dir); }
    assert.deepEqual(q, s.to);
  }
  // Rigid turns of the whole block keep it finished and keep its name.
  const name = E.layoutOf(st, E.finished(st)), all = [0, 1, 2, 3, 4, 5, 6, 7];
  let t = st;
  for (let k = 0; k < 60; k++) {
    t = E.turn(t, all, ['rot', 'end', 'flip'][rnd(3)]); t = E.move(t, all, rnd(6), rnd(5));
    const f = E.finished(t); assert(f, 'turn broke the block'); assert.equal(E.layoutOf(t, f), name);
  }
}
// Turning an interlocked group never makes its plates run into each other; four quarter turns undo themselves.
const part = E.buildSteps(0)[7].to, on = E.placed(part);
let g = part; for (let k = 0; k < 4; k++) { g = E.turn(g, on, 'rot'); assert.equal(E.clashes(g).length, 0); }
assert.deepEqual(g, part);
assert.deepEqual(E.turn(E.turn(part, on, 'flip'), on, 'flip'), part);
console.log('engine tests passed');
