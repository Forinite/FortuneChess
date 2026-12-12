"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getIdentity, saveName } from "../lib/mpIdentity";

const WS_PORT = process.env.NEXT_PUBLIC_WS_PORT || 3738;
// Online: set NEXT_PUBLIC_WS_URL (e.g. wss://my-chess-server.onrender.com) when building. Without it the game server is
// assumed to run next to the page, on the same machine (LAN play, `npm start`).
const WS_URL = (process.env.NEXT_PUBLIC_WS_URL || "").trim();
const serverUrl = () => WS_URL || `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:${WS_PORT}`;

/** Connection to the game server (LAN or online). `view` is "premove" (rooms) or "table" (the shared board). */
export function useMultiplayer(view = "premove") {
  const [status, setStatus] = useState("connecting"); // connecting | open | closed
  const [everOpened, setEverOpened] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [lobby, setLobby] = useState([]);
  const [room, setRoom] = useState(null);
  const [table, setTable] = useState(null);
  const [chat, setChat] = useState([]);
  const [addrs, setAddrs] = useState([]);
  const [error, setError] = useState(null);
  const [name, setName] = useState("");
  const ws = useRef(null);
  const ident = useRef(null);

  const send = useCallback((m) => {
    if (ws.current?.readyState === 1) ws.current.send(JSON.stringify(m));
  }, []);

  useEffect(() => {
    let dead = false;
    let timer;
    let tries = 0;

    const connect = () => {
      const sock = new WebSocket(serverUrl());
      ws.current = sock;
      setStatus("connecting");
      sock.onopen = () => {
        tries = 0;
        setStatus("open");
        setEverOpened(true);
        sock.send(JSON.stringify({ t: "hello", token: ident.current.token, name: ident.current.name, view }));
      };
      sock.onmessage = (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === "lobby") { setLobby(m.rooms); setRoom(null); }
        else if (m.t === "state") setRoom({ ...m.room, recvAt: performance.now() });
        else if (m.t === "left") setRoom(null);
        else if (m.t === "table") setTable({ ...m.table, recvAt: performance.now() });
        else if (m.t === "chat") setChat(m.messages);
        else if (m.t === "chatline") setChat((list) => [...list.slice(-99), m.line]);
        else if (m.t === "info") setAddrs(m.addrs || []);
        else if (m.t === "error") setError(m.message);
      };
      sock.onclose = (ev) => {
        if (dead || ws.current !== sock) return;
        setStatus("closed");
        if (ev.code === 4000) { setReplaced(true); return; }
        timer = setTimeout(connect, Math.min(5000, 500 * 2 ** tries++));
      };
    };

    (async () => {
      const id = await getIdentity();
      if (dead) { id.dispose(); return; }
      ident.current = id;
      setName(id.name);
      connect();
    })();

    return () => {
      dead = true;
      clearTimeout(timer);
      const sock = ws.current;
      ws.current = null;
      sock?.close();
      ident.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4000);
    return () => clearTimeout(t);
  }, [error]);

  const rename = useCallback((n) => {
    if (!ident.current) return;
    const clean = n.trim() || ident.current.name;
    ident.current.name = clean;
    saveName(clean);
    setName(clean);
    send({ t: "hello", token: ident.current.token, name: clean, view });
  }, [send, view]);

  return {
    status, everOpened, replaced, lobby, room, table, chat, addrs, error, name, rename,
    create: (color, opts) => send({ t: "create", color, opts }),
    join: (code) => send({ t: "join", code }),
    plan: (moves) => send({ t: "plan", moves }),
    sit: (color, tc) => send({ t: "sit", color, tc }),
    stand: () => send({ t: "stand" }),
    say: (text) => send({ t: "chat", text }),
    move: (from, to, promotion) => send({ t: "move", from, to, promotion }),
    resign: () => send({ t: "resign" }),
    draw: (action) => send({ t: "draw", action }),
    rematch: () => send({ t: "rematch" }),
    leave: () => send({ t: "leave" }),
  };
}
