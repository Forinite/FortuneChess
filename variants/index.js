import MultiplayerChess from "./multiplayer/MultiplayerChess";
import NormalChess from "./normal/NormalChess";
import PremoveChess from "./premove/PremoveChess";

/**
 * Variant registry — to add a new variant:
 *  1. create variants/<id>/<Component>.js (a client component)
 *  2. add an entry below (optional `props` are passed to the component)
 * The home page and the /play/<id> route pick it up automatically.
 */
export const VARIANTS = [
  {
    id: "normal",
    name: "Normal Chess",
    icon: "♞",
    description: "Standard chess against Stockfish 19, or pass & play with a friend. Optional time controls.",
    Component: NormalChess,
  },
  {
    id: "multiplayer",
    name: "Multiplayer (LAN)",
    icon: "⚔",
    description: "Play normal chess against another person on your network — from another tab, PC or phone.",
    Component: MultiplayerChess,
  },
  {
    id: "premovechess",
    name: "Premove Chess",
    icon: "⏩",
    description: "Two players, one minute to queue premoves blind — then the game plays itself. Illegal move or no moves left loses.",
    Component: PremoveChess,
  },
];

export const getVariant = (id) => VARIANTS.find((v) => v.id === id);
