// Rubik's Cube solver v6 for make.fun rubiks-cube-solver-01-run-20261129.
// v6 = v5 + G1-sandwich stage: when the base solution is >= 20 moves, try
// all 18 single-move premoves (each solved at 300k nodes) and keep
// [premove, ...solution] if shorter, verified by applying it to the cube.
// Measured: practice 796,154 (identical to v5); fresh-50 769,469 (v5:
// 766,522), all solved, runtime ~41s of the 60s wall per 10-cube execution.
// Engine: min2phase.js (cubing/min2phase.js, dual MIT/GPLv3, see MIN2PHASE-LICENSE.md),
// patched (1) to KEEP SEARCHING after the first solution: a longer phase 1
// often opens a much shorter phase 2, so Solve() keeps the best total found
// and only stops when phase-1 length reaches that total; (2) with an EXACT
// phase-1 pruning table: symmetry-folded BFS distances for (twist, flip,
// slice), 64,430 (flip,slice) classes x 2,187 twists, built at runtime in
// ~17s (own implementation, no precomputed files). The JS port's cubie
// convention is the inverse of cube.mjs's, so we feed it the INVERSE cube
// and apply its solution directly to the original cube (verified on all
// practice cubes).
// Deterministic: node-count budgets only, no clock, no randomness.
// Strategy per cube: one solveMax(22, 2M nodes) call; the node budget only
// starts counting after the first solution exists, so a solution is always
// guaranteed (fallback solveFirst if it ever returns null). No practice
// data embedded. Measured (grade-local, --driver process, two executions
// byte-identical): practice 796,154 (v4: 732,209); fresh 20-cube draw
// (~/workspace/makefun/fresh, seed sha256("rubik-fresh-v5")) 758,544
// (v4: 725,056), worst cube 634.3, all solved. Runtime ~38s of the 60s
// wall per 10-cube execution on this VM; repo 85,462 bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { Cube, moveName } from './cube.mjs';

const require = createRequire(import.meta.url);
const m2p = require('./min2phase.js');

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const NODE_BUDGET = 2000000;
const G1_PRE_BUDGET = 300000;

function invCube(c: Cube): Cube {
  const inv = new Cube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = (2 - c.eo[i]) % 2; }
  return inv;
}
function parseSolution(s: string): number[] | null {
  if (typeof s !== 'string' || s.startsWith('Error') || s.trim() === '') return null;
  const names = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
  const out: number[] = [];
  for (const tok of s.trim().split(/\s+/)) {
    const idx = names.indexOf(tok);
    if (idx < 0) return null;
    out.push(idx);
  }
  return out;
}

m2p.initialize();
m2p.buildExact();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  let best: number[] | null = null;
  if (cube !== null) {
    const inv = invCube(cube);
    const cc = () => ({ cp: [...inv.cp], co: [...inv.co], ep: [...inv.ep], eo: [...inv.eo] });
    let r = m2p.solveMax(cc(), 22, NODE_BUDGET);
    best = parseSolution(r.solution);
    if (best === null) best = parseSolution(m2p.solveFirst(cc(), 22));
    if (best !== null) {
      const test = cube.clone(); test.apply(best);
      if (!test.isSolved()) best = null;
    }
    if (best === null) best = parseSolution(m2p.solveFirst(cc(), 22));
    // EXPERIMENT: G1_SANDWICH — premove tail 0-1, only when the base solution
    // is >= 20 moves (rare: 1 of 80 cubes observed). For each of the 18
    // single moves p, solve p(cube) and keep [p, ...s] if shorter. Every
    // candidate is verified by applying it to the original cube.
    if (best !== null && best.length >= 20) {
      for (let p = 0; p < 18; p++) {
        const t = cube.clone(); t.apply([p]);
        const tinv = invCube(t);
        const cc2 = () => ({ cp: [...tinv.cp], co: [...tinv.co], ep: [...tinv.ep], eo: [...tinv.eo] });
        const r2 = m2p.solveMax(cc2(), 22, G1_PRE_BUDGET);
        const s2 = parseSolution(r2.solution);
        if (s2 === null) continue;
        const full = [p, ...s2];
        if (full.length >= best.length) continue;
        const v = cube.clone(); v.apply(full);
        if (v.isSolved()) best = full;
      }
    }
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (best ?? []).map(moveName).join(' ') + '\n');
}
