# Stockfish Chess — Next.js

Stockfish 19 (WebAssembly) running in a Web Worker, with a React UI.

## Run
```bash
npm install
npm run dev        # http://localhost:3737  (also starts the multiplayer server on :3738)
```
Production: `npm run build && npm start`. Requires Node 18.17+.
`npm run dev` / `npm start` start Next.js *and* the multiplayer WebSocket server together (`scripts/run.js`).
The engine files are in `public/engine/`; `next.config.js` sets the COOP/COEP headers needed for multi-threading.

## Structure / adding variants
- `/` — variant picker (reads `variants/index.js`)
- `/play/<id>` — renders that variant's component
- `variants/normal/NormalChess.js` — standard chess
- `hooks/useStockfish.js` — engine hook (also supports clock-managed searches)
- `hooks/useChessClock.js` — reusable chess clock (any variant can use it)
- `lib/timeControl.js` — presets, formatting, timeout-vs-insufficient-material helper

To add a variant: create `variants/<id>/<Name>.js` (a `"use client"` component) and add an entry to `VARIANTS`.

## Moving pieces (all variants)
- Drag a piece, **or click it and then click a destination square**. Clicking the piece again (or elsewhere) deselects it; clicking another of your pieces switches the selection. Pawn promotions opened by a click show a small piece picker over the board.
- **Legal moves** button (next to Flip): toggles dots/rings on the squares the selected piece can go to. The setting is remembered. Click-to-move works with it on or off.
- Shared logic lives in `hooks/useBoardInput.js` — a new variant gets all of this by calling `useBoardInput(...)` and spreading `boardProps` onto `<Chessboard>`.

## Time controls (Normal Chess)
- Presets: Bullet 1+0 / 2+1, Blitz 3+0 / 3+2 / 5+0 / 5+3, Rapid 10+0 / 10+5 / 15+10, Classical 30+0 / 60+0, plus **Custom** minutes + increment, or **Unlimited**.
- Clocks start once both sides have made their first move; increment (Fischer) is added after each move from then on.
- Running out of time loses, unless the opponent can't possibly mate (then it's a draw).
- Stockfish reads the real clock (`go wtime/btime/winc/binc`) and budgets its own time; in "Thinking time" mode its per-move time is capped by what's left on its clock.
- Undo restores the clocks to how they were at that point.
- Changing the control before the first move applies at once; mid-game it applies from the next New game.

## Multiplayer (LAN)
- `server/multiplayer.mjs` — WebSocket server (port 3738, `WS_PORT` to change). Authoritative: validates every move with chess.js, runs the clocks, handles resign / draw offers / rematch (colours swap) / reconnects.
- `hooks/useMultiplayer.js` + `variants/multiplayer/MultiplayerChess.js` — lobby (create, join by code, open-games list, invite links) and the game view.
- Each browser **tab** is its own player (identity lives in sessionStorage; duplicated tabs get a fresh identity).
- Other devices: open `http://<your-LAN-IP>:3737/play/multiplayer` (the terminal prints the addresses). Allow Node through the firewall for ports 3737 and 3738.
- Rooms live in memory — restarting the server clears them.
- Play vs Stockfish (Normal Chess) should be opened via `localhost`: the engine's multi-threading needs a secure context, which a plain-http LAN address isn't.

## Premove Chess (multiplayer variant)
Two players each get **60 s** (`PLAN_MS` in `server/multiplayer.mjs`) to queue as many moves as they like, without seeing the other's pieces move. After that the game plays itself (one ply per second, `STEP_MS`): White's premove #1, Black's premove #1, White's #2 …
- An **illegal premove**, or having **no premove left on your turn**, loses. Checkmate / draws end the game normally. If nobody queued anything it's a draw.
- Opponent's premoves stay secret until the game ends; then both lists are revealed.
- A piece can only be premoved the way it moves (`lib/premoveGeometry.js`): a rook can't go diagonally, a pawn goes forward (2 from its start rank) or diagonally, castling only if king/rook are unmoved in your plan, etc. Blocking pieces are ignored (the board will have changed by then), and you **may "capture" your own piece** — it is a recapture if the opponent takes on that square first. If nobody does, that premove is illegal when played and loses.
- Whether a premove is *really* legal is only decided when it is played, by the server (chess.js). The planning board just moves your own pieces; the opponent's stay on their start squares.
- Leaving mid-game forfeits. Rematch swaps colors. Premove rooms and normal multiplayer rooms are separate lobbies.
"# FortuneChess" 
