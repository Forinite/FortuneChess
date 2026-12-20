"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const WORKER_PATH = "/engine/stockfish-19-lite.js";

export function parseInfo(line) {
  const cp = line.match(/score cp (-?\d+)/);
  const mate = line.match(/score mate (-?\d+)/);
  const depth = line.match(/ depth (\d+)/);
  const pv = line.split(" pv ")[1];
  return {
    multipv: Number((line.match(/ multipv (\d+)/) || [])[1] || 1),
    cp: cp ? Number(cp[1]) : null,
    mate: mate ? Number(mate[1]) : null,
    depth: depth ? Number(depth[1]) : 0,
    pv: pv ? pv.trim().split(/\s+/) : [],
  };
}

/**
 * One Stockfish Web Worker. Searches run one at a time: requesting a new one
 * while another is running sends `stop` and starts the new one on `bestmove`.
 * job = { fen, skill, elo, depth, movetime, clock: {w,b,inc}, multipv, searchmoves: [uci…], onInfo, onDone }
 * `multipv` + `searchmoves` score several given moves at once (info lines then carry `multipv`).
 *
 * `enabled = false` -> no worker is created at all (saves ~1.5 MB of WASM and a thread when not needed).
 */
export function useStockfish(threads = 1, enabled = true) {
  const worker = useRef(null);
  const current = useRef(null);
  const queued = useRef(null);
  const [ready, setReady] = useState(false);

  const send = (cmd) => worker.current?.postMessage(cmd);

  const start = (job) => {
    current.current = job;
    if (job.elo !== undefined) {
      send("setoption name UCI_LimitStrength value true");
      send(`setoption name UCI_Elo value ${job.elo}`);
    } else {
      send("setoption name UCI_LimitStrength value false");
      send(`setoption name Skill Level value ${job.skill ?? 20}`);
    }
    send(`setoption name MultiPV value ${job.multipv || 1}`);
    send(`position fen ${job.fen}`);
    const go = [];
    if (job.movetime) go.push(`movetime ${job.movetime}`);
    if (job.depth) go.push(`depth ${job.depth}`);
    if (job.clock) {
      const c = job.clock;
      go.push(`wtime ${Math.max(1, Math.round(c.w))} btime ${Math.max(1, Math.round(c.b))} winc ${c.inc} binc ${c.inc}`);
    }
    // `searchmoves` swallows every token after it, so it has to come last
    if (job.searchmoves?.length) go.push(`searchmoves ${job.searchmoves.join(" ")}`);
    send(`go ${go.length ? go.join(" ") : "depth 14"}`);
  };

  useEffect(() => {
    if (!enabled) return;
    const w = new Worker(WORKER_PATH);
    worker.current = w;
    w.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data : String(e.data?.data ?? e.data);
      if (line === "uciok") {
        if (threads > 1) w.postMessage(`setoption name Threads value ${threads}`);
        w.postMessage("isready");
      } else if (line === "readyok") {
        setReady(true);
      } else if (line.startsWith("info") && line.includes(" pv ")) {
        current.current?.onInfo?.(parseInfo(line));
      } else if (line.startsWith("bestmove")) {
        const done = current.current;
        const next = queued.current;
        current.current = null;
        queued.current = null;
        if (next) {
          if (!next.noop) start(next);
        } else {
          done?.onDone?.(line.split(" ")[1]);
        }
      }
    };
    w.postMessage("uci");
    return () => {
      w.terminate();
      worker.current = null;
      current.current = null;
      queued.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const request = useCallback((job) => {
    if (current.current) {
      queued.current = job;
      send("stop");
    } else {
      start(job);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = useCallback(() => {
    if (current.current) {
      queued.current = { noop: true };
      send("stop");
    }
  }, []);

  return { ready, request, cancel };
}
