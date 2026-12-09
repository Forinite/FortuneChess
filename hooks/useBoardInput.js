"use client";
import { useCallback, useEffect, useState } from "react";

const KEY = "chess.showLegalMoves";

/** "Show legal moves" toggle, remembered between visits and shared by every variant. */
export function useShowHints() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY);
      if (v !== null) setOn(v === "1");
    } catch {}
  }, []);
  const toggle = useCallback(() => {
    setOn((p) => {
      const n = !p;
      try { localStorage.setItem(KEY, n ? "1" : "0"); } catch {}
      return n;
    });
  }, []);
  return [on, toggle];
}

const SELECTED = "rgba(20,110,60,.55)";
const DOT = "radial-gradient(circle, rgba(20,85,30,.5) 19%, transparent 21%)";
const RING = "radial-gradient(circle, transparent 62%, rgba(20,85,30,.5) 64%)";

/**
 * Click-to-move + move hints for react-chessboard, shared by all variants.
 *
 *  resetKey    changes whenever the position changes -> clears the selection
 *  color       colour of the side moving (for the promotion picker)
 *  canSelect   (square) => may the player pick up the piece on this square right now?
 *  getTargets  (square) => squares that piece can move to
 *  hasPiece    (square) => is there a piece there (capture ring instead of dot)?
 *  isPromotion (from, to) => does this move need a promotion choice?
 *  onMove      (from, to, promo?) => boolean (true if the move was accepted)
 *  showHints   draw dots / rings on the target squares
 */
export function useBoardInput({ resetKey, color, canSelect, getTargets, hasPiece, isPromotion, onMove, showHints }) {
  const [selected, setSelected] = useState(null);
  const [pending, setPending] = useState(null); // { from, to } waiting for a promotion choice

  useEffect(() => {
    setSelected(null);
    setPending(null);
  }, [resetKey]);

  const active = selected && canSelect(selected) ? selected : null;
  const targets = active ? getTargets(active) : [];

  const clickSquare = (square) => {
    if (pending) {
      setPending(null);
      setSelected(null);
      return;
    }
    if (active) {
      if (square === active) return setSelected(null);
      if (targets.includes(square)) {
        if (isPromotion(active, square)) return setPending({ from: active, to: square });
        onMove(active, square);
        return setSelected(null);
      }
    }
    setSelected(canSelect(square) ? square : null);
  };

  const boardProps = {
    onSquareClick: clickSquare,
    onPieceDragBegin: (_piece, square) => {
      setPending(null);
      setSelected(canSelect(square) ? square : null);
    },
    onPieceDragEnd: () => setSelected(null),
    onPieceDrop: (from, to) => {
      setSelected(null);
      return onMove(from, to);
    },
    onPromotionPieceSelect: (piece, from, to) => {
      setSelected(null);
      return !!(piece && from && to) && onMove(from, to, piece[1].toLowerCase());
    },
  };

  const decorate = (base = {}) => {
    if (!active) return base;
    const out = { ...base };
    out[active] = { ...out[active], background: SELECTED };
    if (showHints) {
      for (const t of targets) {
        const layer = hasPiece(t) ? RING : DOT;
        const prev = out[t]?.background;
        out[t] = { ...out[t], background: prev ? `${layer}, ${prev}` : layer };
      }
    }
    return out;
  };

  const promo = pending
    ? {
        color,
        onPick: (p) => {
          const { from, to } = pending;
          setPending(null);
          setSelected(null);
          onMove(from, to, p);
        },
        onCancel: () => {
          setPending(null);
          setSelected(null);
        },
      }
    : null;

  return { boardProps, decorate, promo };
}
