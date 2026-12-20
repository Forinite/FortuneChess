// Variant registry (metadata only — it must NOT import the game components, or the home page would
// compile every game and the whole chess stack just to show a few cards).
//
// To add a variant:
//  1. create variants/<id>/<Component>.js (a client component)
//  2. create app/play/<route>/page.js that renders it
//  3. add an entry below
export const VARIANTS = [
  {
    id: "normal",
    route: "normal",
    name: "Normal Chess",
    piece: "wN",
    blurb: "Classic chess against Stockfish 19, or pass & play on one screen. Optional clocks, adjustable strength, hints.",
    tags: ["vs engine", "pass & play", "clocks"],
  },
  {
    id: "multiplayer",
    route: "multiplayer",
    name: "Multiplayer",
    piece: "wK",
    blurb: "One live board. Take a seat for a blitz game, or watch and chat with other spectators.",
    tags: ["online", "blitz", "spectators"],
  },
  {
    id: "premove",
    route: "premovechess",
    name: "Premove Chess",
    piece: "wR",
    blurb: "One minute to queue moves blind, then the game plays itself. Play a friend or Stockfish. Optional king capture and boards up to 15×15.",
    tags: ["vs Stockfish", "online", "blind"],
  },
  {
    id: "trapdoor",
    route: "trapdoorchess",
    name: "Trap Door Chess",
    piece: "wB",
    blurb: "Normal chess, but every 12 moves the outer ring of the board falls away, taking its pieces with it. Play Stockfish or a friend.",
    tags: ["vs Stockfish", "pass & play", "shrinking board"],
  },
];
