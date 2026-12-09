// Starts Next.js (dev or production) AND the multiplayer WebSocket server together.
const { spawn } = require("node:child_process");
const os = require("node:os");
const path = require("node:path");

const mode = process.argv[2] === "start" ? "start" : "dev";
const port = process.env.PORT || "3737";
const wsPort = process.env.WS_PORT || "3738";
const env = { ...process.env, NEXT_PUBLIC_WS_PORT: wsPort, WS_PORT: wsPort };

const nextBin = require.resolve("next/dist/bin/next");
const children = [
  spawn(process.execPath, [nextBin, mode, "-H", "0.0.0.0", "-p", port], { stdio: "inherit", env }),
  spawn(process.execPath, [path.join(__dirname, "..", "server", "multiplayer.mjs")], { stdio: "inherit", env }),
];

let exiting = false;
const stop = (code = 0) => {
  if (exiting) return;
  exiting = true;
  children.forEach((c) => { try { c.kill(); } catch {} });
  process.exit(code);
};
children.forEach((c) => c.on("exit", (code) => stop(code ?? 0)));
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

setTimeout(() => {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
  console.log("\n  Multiplayer on your network:");
  ips.forEach((ip) => console.log(`    http://${ip}:${port}/play/multiplayer`));
  console.log(`  (game server on port ${wsPort} — allow Node through your firewall if others can't connect)\n`);
}, 3000);
