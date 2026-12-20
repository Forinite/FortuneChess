// The Premove Chess opponent: it has to write its whole list of moves BEFORE seeing a single reply.
//
// Stockfish can't do that on its own (it always sees the real position, and only knows 8×8 chess), so the
// planner works like this:
//
//  1. It imagines many possible opponents (sensible, sloppy and wild ones) and replays the game against
//     each of them in its head, move by move.
//  2. For every move it adds to its list it only considers moves that are LEGAL IN EVERY imagined game —
//     an illegal premove loses the game on the spot — and prefers the ones that leave nothing hanging.
//  3. On the standard 8×8 board (checkmate rules) Stockfish scores those robust candidates in the main
//     imagined game, so the plan is as strong as the robustness allows. Other board sizes, and king-capture
//     games, use the built-in evaluation instead.
import { advance, cloneGame, hasMoves, legalMoves, newGame, squareName, boardAfter } from "./premoveRules.mjs";
import { evalPos, hangValue, VAL } from "./engineEval.mjs";
import { posToFen } from "./fen.mjs";

const other = (c) => (c === "w" ? "b" : "w");
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += Math.random(); return (s - 3) / 0.7; };
const tickDefault = () => new Promise((r) => setTimeout(r, 0));

export const stockfishApplies = (opts) => opts.w === 8 && opts.h === 8 && !opts.kingCapture;

/** The imagined opponent picks a move: greedy on the evaluation, blurred by `noise` centipawns. */
function opponentMove(g, box, noise) {
  const moves = legalMoves(g);
  if (!moves.length) return null;
  const sign = g.turn === "w" ? 1 : -1;
  let best = null, bestV = -Infinity;
  for (const m of moves) {
    const v = sign * evalPos(boardAfter(g.pos, m), box) + gauss() * noise;
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

/** Did this move end the game? (mate/stalemate, or the king was taken in king-capture games) */
function ended(g, a) {
  if (g.opts.kingCapture) return a.victim?.[1] === "K";
  return !hasMoves(g);
}

/**
 * Build a premove list for `color`.
 *  opts   { w, h, kingCapture }
 *  skill  1–20 (blurs the choice among the robust moves)
 *  scoreWithStockfish  optional async (fen, ucis) => { uci: cp (side to move) }
 */
export async function planPremoves(opts, color, { skill = 10, count = 150, scoreWithStockfish = null, shouldStop = () => false, tick = tickDefault, onProgress } = {}) {
  const box = { x0: 0, x1: opts.w - 1, y0: 0, y1: opts.h - 1 };
  const name = (f, r) => squareName(f, r, opts);
  const sign = color === "w" ? 1 : -1;
  const noises = [...Array(10).fill(40), ...Array(6).fill(200), ...Array(10).fill(5000)]; // sensible, sloppy, and effectively random opponents
  let worlds = noises.map((noise) => ({ g: newGame(opts), noise, over: false }));
  const useSf = !!scoreWithStockfish && stockfishApplies(opts);
  const plan = [];

  // Black replies to White's first move in every imagined game
  if (color === "b") {
    for (const w of worlds) {
      const m = opponentMove(w.g, box, w.noise);
      if (m) advance(w.g, m);
    }
  }

  for (let step = 0; step < count; step++) {
    if (shouldStop()) return null;
    worlds = worlds.filter((w) => !w.over);
    if (!worlds.length) break;

    // moves that are legal in how many imagined games?
    const legal = worlds.map((w) => legalMoves(w.g));
    const seen = new Map();
    legal.forEach((list, k) => list.forEach((m) => {
      const e = seen.get(m.uci);
      if (e) e.worlds.push(k);
      else seen.set(m.uci, { move: m, worlds: [k] });
    }));
    if (!seen.size) break;
    let pool = [...seen.values()];
    const top = Math.max(...pool.map((e) => e.worlds.length));
    pool = pool.filter((e) => e.worlds.length === top);

    // local score on a few of the imagined games: material/position after the move, minus what it leaves hanging
    const sample = worlds.map((_, k) => k).sort(() => Math.random() - 0.5).slice(0, 5);
    const local = new Map();
    for (const e of pool) {
      let sum = 0, n = 0;
      for (const k of sample) {
        if (!e.worlds.includes(k)) continue;
        const c = cloneGame(worlds[k].g);
        advance(c, e.move);
        let v = sign * evalPos(c.pos, box);
        let hang = 0;
        for (const sq in c.pos) if (c.pos[sq][0] === color) hang = Math.max(hang, hangValue(c.pos, sq, name));
        // what the opponent can win on its next move counts, but a recapture-protected piece is fine (hangValue knows)
        v -= hang * 0.9;
        // Moves whose legality depends on what the opponent does are a gamble: captures, and the king walking about
        const mover = worlds[k].g.pos[e.move.from][1];
        if (worlds[k].g.pos[e.move.to] || e.move.enPassant) v -= 60;
        if (mover === "K" && !e.move.rook) v -= 400;
        sum += v; n++;
      }
      local.set(e.move.uci, n ? sum / n : -1e6);
    }

    // Stockfish (standard board only) on the first imagined game, for the best few robust candidates
    let sf = null;
    if (useSf && step < 40) { // later on the imagined games have drifted too far from anything real
      const ranked = pool.slice().sort((a, b) => local.get(b.move.uci) - local.get(a.move.uci)).slice(0, 14);
      const k0 = ranked[0].worlds[0];
      const g0 = worlds[k0].g;
      const usable = ranked.filter((e) => e.worlds.includes(k0));
      if (usable.length) {
        const fen = posToFen(g0.pos, { turn: g0.turn, castle: g0.castle, ep: g0.ep, half: g0.half, full: Math.floor(step) + 1 });
        sf = await scoreWithStockfish(fen, usable.map((e) => e.move.uci));
      }
      if (shouldStop()) return null;
    }

    const noise = (20 - Math.min(20, Math.max(1, skill))) * 10;
    let best = null, bestV = -Infinity;
    for (const e of pool) {
      const u = e.move.uci;
      let v = local.get(u) * (sf ? 0.4 : 1);
      if (sf) v += sf[u] ?? -150;
      v += gauss() * noise;
      if (v > bestV) { bestV = v; best = e; }
    }
    plan.push(best.move.uci);
    onProgress?.(plan.length);

    // advance every imagined game: our move, then the imagined opponent's reply
    for (let k = 0; k < worlds.length; k++) {
      const w = worlds[k];
      if (!best.worlds.includes(k)) { w.over = true; continue; } // (only happens if no move was legal everywhere)
      const mv = legal[k].find((m) => m.uci === best.move.uci);
      const a = advance(w.g, mv);
      if (ended(w.g, a)) { w.over = true; continue; }
      const reply = opponentMove(w.g, box, w.noise);
      if (!reply) { w.over = true; continue; }
      const b = advance(w.g, reply);
      if (ended(w.g, b)) w.over = true;
    }
    if (step % 4 === 3) await tick();
  }
  return plan;
}
