// The Trap Door Chess opponent.
//
// Stockfish only knows normal chess, so it can't be used as is: it doesn't know that the rim will fall,
// and on a shrunken board it would happily plan moves onto squares that no longer exist. The opponent
// therefore combines three things:
//
//  1. Rules  — every candidate is a legal Trap Door move (searchmoves restricts Stockfish to them), and a
//              move that wins or loses on the spot (king falls, mate, exposed king) is decided exactly.
//  2. Fall plan — a "tempo budget" model scores how much material each side will lose when the next rim
//              falls, given how many moves it still has to bring its rim pieces to safety.
//  3. Strength — on the full board, with the fall still far away, Stockfish scores each legal move
//              (MultiPV, standard chess). Otherwise (shrunken board, or the fall is about to happen) a
//              built-in alpha-beta search that plays by the real rules, including the fall, takes over.
import { FILES, fileOf, rankOf } from "./premoveRules.mjs";
import { evalPos, VAL, lowestAttacker } from "./engineEval.mjs";
import { posToFen } from "./fen.mjs";
import { applyMove, bounds, cloneLight, hasMoves, inCheck, legalMoves, MAX_LEVEL, nextRim } from "./trapdoorRules.mjs";

const MATE = 100000;
const other = (c) => (c === "w" ? "b" : "w");
const KING_SLACK = 3; // spare moves the king needs on top of its own way out
const OPP_WEIGHT = 0.6; // the opponent can still save its pieces, so its expected losses count less than ours

// ---------- the fall plan ----------

/** Moves `side` still gets to play before the rim falls (the move that triggers the fall included). */
function movesBeforeFall(g, side) {
  const n = g.every * 2;
  const P = n - (g.plies % n); // plies up to and including the one after which the rim falls
  let mover = g.turn, count = 0;
  for (let k = 0; k < P; k++) {
    if (mover === side) count++;
    mover = other(mover);
  }
  return count;
}
export const pliesBeforeFall = (g) => (g.level >= MAX_LEVEL ? Infinity : g.every * 2 - (g.plies % (g.every * 2)));

/** Fewest of their own moves a piece needs to get off the rim (Infinity: it can't). Own pieces in the way cost a move each. */
function evacCost(g, sq, rim) {
  const b = bounds(g.level);
  const name = (f, r) => (f < b.lo || f > b.hi || r - 1 < b.lo || r - 1 > b.hi ? null : FILES[f] + r);
  const piece = g.pos[sq];
  const color = piece[0], type = piece[1];
  const dist = new Map([[sq, 0]]);
  const todo = [[0, sq]];
  while (todo.length) {
    todo.sort((x, y) => x[0] - y[0]);
    const [d, cur] = todo.shift();
    if (d > dist.get(cur)) continue;
    if (cur !== sq && !rim.has(cur)) return d;
    if (d >= 6) continue;
    const f = fileOf(cur), r = rankOf(cur);
    const relax = (to, cost) => {
      if (to && d + cost < (dist.get(to) ?? Infinity)) {
        dist.set(to, d + cost);
        todo.push([d + cost, to]);
      }
    };
    const land = (to) => {
      if (!to) return null;
      const q = g.pos[to];
      return q && q[0] === color ? 1 : 0; // own piece there: it has to move first
    };
    if (type === "P") {
      const to = name(f, r + (color === "w" ? 1 : -1));
      if (to && !g.pos[to]) relax(to, 1);
    } else if (type === "N" || type === "K") {
      const steps = type === "N"
        ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
        : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      for (const [a, c] of steps) {
        const to = name(f + a, r + c);
        const extra = land(to);
        if (extra !== null) relax(to, 1 + extra);
      }
    } else {
      const dirs = [];
      if (type !== "B") dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      if (type !== "R") dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      for (const [a, c] of dirs) {
        let passed = 0;
        for (let k = 1; ; k++) {
          const to = name(f + a * k, r + c * k);
          if (!to) break;
          const q = g.pos[to];
          if (q && q[0] !== color) { relax(to, 1 + passed); break; }
          relax(to, 1 + passed + (q ? 1 : 0));
          if (q) passed++;
        }
      }
    }
  }
  return Infinity;
}

/** Material `side` can expect to lose at the next fall, assuming it spends its remaining moves on the most valuable pieces first. */
export function expectedLoss(g, side) {
  if (g.level >= MAX_LEVEL) return 0;
  const rim = new Set(nextRim(g.level));
  const doomed = [];
  for (const sq of rim) {
    const p = g.pos[sq];
    if (p && p[0] === side) doomed.push({ sq, king: p[1] === "K", val: VAL[p[1]], d: evacCost(g, sq, rim) });
  }
  if (!doomed.length) return 0;
  doomed.sort((x, y) => y.val - x.val);
  if (globalThis.__dbg) console.log(doomed.map((x) => x.sq + ":" + x.d).join(" "));
  const count = movesBeforeFall(g, side);
  let budget = count >= 3 ? count - 1 : count; // keep a spare move while there is time
  let loss = 0;
  for (const x of doomed) {
    // The king must be out with moves to spare: a check or a blocked path can cost a tempo, and it can't be lost.
    if (x.king ? count >= x.d + KING_SLACK : x.d <= budget) budget = Math.max(0, budget - x.d);
    else loss += x.val;
  }
  return loss;
}

/** Centipawns, from `me`'s side: opponent's expected fall losses minus mine. */
export const fallTerm = (g, me) => (g.level >= MAX_LEVEL ? 0 : OPP_WEIGHT * expectedLoss(g, other(me)) - expectedLoss(g, me));

// ---------- the built-in search ----------

function nameFor(g) {
  const b = bounds(g.level);
  return (f, r) => (f < b.lo || f > b.hi || r - 1 < b.lo || r - 1 > b.hi ? null : FILES[f] + r);
}
const boxOf = (g) => { const b = bounds(g.level); return { x0: b.lo, x1: b.hi, y0: b.lo, y1: b.hi }; };
const sideEval = (g) => (g.turn === "w" ? 1 : -1) * evalPos(g.pos, boxOf(g));
const isCapture = (g, m) => !!g.pos[m.to] || !!m.enPassant;
const order = (g, moves) =>
  moves.sort((a, b) => score(g, b) - score(g, a));
function score(g, m) {
  let s = 0;
  const v = g.pos[m.to];
  if (v) s += 10 * VAL[v[1]] - VAL[g.pos[m.from][1]] / 10;
  if (m.promo) s += 800;
  return s;
}
const mateScore = (winner, mover, ply) => (winner === mover ? MATE - ply : winner === null ? 0 : -(MATE - ply));

function qsearch(g, alpha, beta, ctx, q) {
  ctx.nodes++;
  const stand = sideEval(g);
  if (q >= 4 || stand >= beta) return Math.max(stand, alpha) >= beta ? stand : stand;
  if (stand > alpha) alpha = stand;
  const caps = order(g, legalMoves(g).filter((m) => isCapture(g, m)));
  for (const m of caps) {
    const c = cloneLight(g);
    const a = applyMove(c, m);
    const v = a.fallResult ? mateScore(a.fallResult.winner, a.mover, ctx.ply) : -qsearch(c, -beta, -alpha, ctx, q + 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function negamax(g, depth, alpha, beta, ctx) {
  ctx.nodes++;
  const moves = legalMoves(g);
  if (!moves.length) return inCheck(g) ? -(MATE - ctx.ply) : 0;
  if (depth <= 0) return qsearch(g, alpha, beta, ctx, 0);
  let best = -Infinity;
  for (const m of order(g, moves)) {
    const c = cloneLight(g);
    const a = applyMove(c, m);
    ctx.ply++;
    const v = a.fallResult ? mateScore(a.fallResult.winner, a.mover, ctx.ply) : -negamax(c, depth - 1, -beta, -alpha, ctx);
    ctx.ply--;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}

/** A move that ends the game (or the fight) on the spot: +MATE / -MATE / 0, or null when play goes on. */
function immediate(g, m) {
  const c = cloneLight(g);
  const a = applyMove(c, m);
  if (a.fallResult) return mateScore(a.fallResult.winner, a.mover, 0);
  if (!hasMoves(c)) return inCheck(c) ? MATE : 0;
  return null;
}

const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += Math.random(); return (s - 3) / 0.7; };
const tickDefault = () => new Promise((r) => setTimeout(r, 0));

/**
 * Pick a move for the side to move.
 *  g       trapdoorRules game
 *  skill   1–20 (noise added to the scores; also the search depth)
 *  scoreWithStockfish  optional async (fen, ucis) => { uci: centipawns (side to move) } | null
 *  shouldStop          () => true to abandon the search
 * Returns { uci, info } or null.
 */
export async function chooseTrapdoorMove(g, { skill = 10, scoreWithStockfish = null, shouldStop = () => false, tick = tickDefault } = {}) {
  const me = g.turn;
  const moves = legalMoves(g);
  if (!moves.length) return null;

  const P = pliesBeforeFall(g);
  const small = g.level >= MAX_LEVEL;
  const depth = (skill >= 17 ? 4 : skill >= 6 ? 3 : 2) + (small ? 1 : 0);
  const deadline = Date.now() + 2200 + skill * 80; // wall-clock budget for the built-in search
  const useStockfish = !!scoreWithStockfish && g.level === 0 && P > 3;

  // 1. exact outcomes
  const exact = new Map();
  for (const m of moves) exact.set(m.uci, immediate(g, m));
  const winning = moves.find((m) => exact.get(m.uci) === MATE);
  if (winning) return { uci: winning.uci, info: "forced win" };

  // 2. base scores
  const base = new Map();
  let source = "search";
  if (useStockfish) {
    const fen = posToFen(g.pos, { turn: g.turn, castle: g.castle, ep: g.ep, half: g.half, full: Math.floor(g.plies / 2) + 1 });
    const sf = await scoreWithStockfish(fen, moves.map((m) => m.uci));
    if (shouldStop()) return null;
    if (sf) {
      const vals = Object.values(sf);
      const floor = (vals.length ? Math.min(...vals) : 0) - 60;
      for (const m of moves) base.set(m.uci, sf[m.uci] ?? floor);
      source = "stockfish";
    }
  }
  if (source === "search") {
    const ctx = { nodes: 0, ply: 0 };
    const limit = 40000 + skill * 4000;
    const margin = (20 - Math.min(20, Math.max(1, skill))) * 30 + 120; // moves further below the best than this can't be picked anyway
    for (let d = 1; d <= depth; d++) {
      const round = new Map();
      let top = -Infinity;
      const list = order(g, moves.slice());
      // the best move of the previous round goes first so the window is tight early
      if (base.size) list.sort((a, b) => (base.get(b.uci) ?? -Infinity) - (base.get(a.uci) ?? -Infinity));
      let cut = false;
      for (const m of list) {
        if (shouldStop()) return null;
        if (d > 1 && Date.now() > deadline) { cut = true; break; }
        const v0 = exact.get(m.uci);
        if (v0 !== null && v0 !== undefined) { round.set(m.uci, v0); top = Math.max(top, v0); continue; }
        const c = cloneLight(g);
        applyMove(c, m);
        ctx.ply = 1;
        const v = -negamax(c, d - 1, -MATE, top === -Infinity ? MATE : -(top - margin), ctx);
        round.set(m.uci, v);
        if (v > top) top = v;
        await tick();
      }
      if (cut) break; // an unfinished round is thrown away: its scores aren't comparable
      for (const [k, v] of round) base.set(k, v);
      if (ctx.nodes > limit) break;
    }
  }

  // 3. fall plan (skipped when the search already saw the fall happen)
  const total = new Map();
  for (const m of moves) {
    let v = base.get(m.uci);
    const ex = exact.get(m.uci);
    if (ex !== null && ex !== undefined) v = ex;
    else if (!(source === "search" && P <= depth)) {
      const c = cloneLight(g);
      const a = applyMove(c, m);
      if (!a.fall) v += fallTerm(c, me);
    }
    total.set(m.uci, v);
  }

  // 4. strength: noise on the scores, never enough to pick a move that loses on the spot over one that doesn't
  const noise = (20 - Math.min(20, Math.max(1, skill))) * 12;
  let best = null, bestV = -Infinity;
  for (const m of moves) {
    const raw = total.get(m.uci);
    const v = Math.abs(raw) >= MATE - 100 ? raw : raw + gauss() * noise;
    if (v > bestV) { bestV = v; best = m; }
  }
  return { uci: best.uci, info: source === "stockfish" ? "Stockfish + fall plan" : `search depth ${depth}` };
}
