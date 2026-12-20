"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { planPremoves, stockfishApplies } from "../lib/premoveAI.mjs";
import { makeSfScorer } from "../lib/sfScore";
import { newGame, playMove } from "../lib/premoveRules.mjs";

const PLAN_MS = 60_000; // same as the server
const STEP_MS = 1_000;
const other = (c) => (c === "w" ? "b" : "w");

/**
 * A Premove Chess game against the built-in Stockfish planner, run entirely in the browser.
 * It produces the same `room` object the multiplayer server sends, so the online game screen is reused as is.
 * `sf` is a useStockfish() handle (may not be ready yet; then the planner falls back to its own evaluation).
 */
export function useLocalPremove(sf) {
  const [room, setRoom] = useState(null);
  const R = useRef({ token: 0, round: 0, v: 0 });
  const sfRef = useRef(sf);
  sfRef.current = sf;

  const stopTimers = () => {
    clearTimeout(R.current.planTimer);
    clearInterval(R.current.execTimer);
  };

  const publish = useCallback(() => {
    const r = R.current;
    if (!r.game) return;
    const over = r.status === "over";
    setRoom({
      code: "", local: true, you: r.you, v: ++r.v, status: r.status, result: r.result, opts: r.opts,
      pos: r.game.pos, turn: r.game.turn, sans: r.sans, last: r.last,
      players: { w: { name: r.you === "w" ? "You" : "Stockfish", connected: true }, b: { name: r.you === "b" ? "You" : "Stockfish", connected: true } },
      rematch: { w: false, b: false }, round: r.round, planTotal: PLAN_MS,
      planLeft: r.status === "planning" ? Math.max(0, r.planEnds - performance.now()) : 0,
      plan: r.plans[r.you], executed: r.idx[r.you],
      waitingForEngine: r.status === "planning" && r.starting,
      ...(over ? { plans: r.plans, idx: r.idx } : {}),
      recvAt: performance.now(),
    });
  }, []);

  const endGame = (result) => {
    const r = R.current;
    stopTimers();
    r.status = "over";
    r.result = result;
    publish();
  };

  const step = () => {
    const r = R.current;
    if (r.status !== "playing") return clearInterval(r.execTimer);
    const mover = r.game.turn;
    const list = r.plans[mover];
    const i = r.idx[mover];
    if (i >= list.length) {
      return endGame({ winner: other(mover), loser: mover, reason: "out of premoves", failed: { color: mover, index: i, move: null } });
    }
    const played = playMove(r.game, list[i]);
    if (!played) {
      return endGame({ winner: other(mover), loser: mover, reason: "illegal premove", failed: { color: mover, index: i, move: list[i] } });
    }
    r.idx[mover] = i + 1;
    r.sans.push(played.san);
    r.last = { from: played.from, to: played.to };
    if (played.result) endGame(played.result);
    else publish();
  };

  const startExecution = async (token) => {
    const r = R.current;
    if (r.token !== token || r.status !== "planning" || r.starting) return;
    clearTimeout(r.planTimer);
    r.starting = true;
    publish();
    await r.enginePlan; // the engine is normally done long before the minute is up
    if (r.token !== token) return;
    r.starting = false;
    r.status = "playing";
    r.idx = { w: 0, b: 0 };
    if (!r.plans.w.length && !r.plans.b.length) return endGame({ winner: null, reason: "nobody entered any premoves" });
    publish();
    r.execTimer = setInterval(step, STEP_MS);
  };

  /** color: "w" | "b" | "r" (random). skill 1–20. */
  const start = useCallback((color, opts, skill = 10) => {
    const r = R.current;
    stopTimers();
    sfRef.current?.cancel?.();
    const token = ++r.token;
    r.you = color === "r" ? (Math.random() < 0.5 ? "w" : "b") : color;
    r.opts = opts;
    r.skill = skill;
    r.game = newGame(opts);
    r.sans = [];
    r.last = null;
    r.result = null;
    r.plans = { w: [], b: [] };
    r.idx = { w: 0, b: 0 };
    r.round += 1;
    r.status = "planning";
    r.starting = false;
    r.planEnds = performance.now() + PLAN_MS;
    const engine = other(r.you);
    const s = sfRef.current;
    const scoreWithStockfish = s?.ready && stockfishApplies(opts) ? makeSfScorer(s, 110) : null;
    r.enginePlan = planPremoves(opts, engine, { skill, scoreWithStockfish, shouldStop: () => r.token !== token })
      .then((plan) => { if (r.token === token && plan) r.plans[engine] = plan; })
      .catch(() => { if (r.token === token) r.plans[engine] = []; });
    r.planTimer = setTimeout(() => startExecution(token), PLAN_MS + 300);
    publish();
  }, [publish]);

  const plan = useCallback((moves) => {
    const r = R.current;
    if (r.status === "planning") r.plans[r.you] = moves;
  }, []);

  const startNow = useCallback(() => startExecution(R.current.token), []); // eslint-disable-line react-hooks/exhaustive-deps

  const leave = useCallback(() => {
    const r = R.current;
    r.token++;
    stopTimers();
    sfRef.current?.cancel?.();
    r.status = "idle";
    setRoom(null);
  }, []);

  const rematch = useCallback(() => {
    const r = R.current;
    start(other(r.you), r.opts, r.skill);
  }, [start]);

  useEffect(() => () => { R.current.token++; stopTimers(); }, []);

  return { room, start, plan, startNow, leave, rematch, addrs: [] };
}
