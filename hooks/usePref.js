"use client";
import { useCallback, useEffect, useState } from "react";

/** useState that remembers its value in localStorage (read after mount, so SSR matches). */
export function usePref(key, initial) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`pref:${key}`);
      if (raw !== null) setValue(JSON.parse(raw));
    } catch {}
  }, [key]);
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      try { localStorage.setItem(`pref:${key}`, JSON.stringify(v)); } catch {}
      return v;
    });
  }, [key]);
  return [value, set];
}
