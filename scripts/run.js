// Starts Next.js AND the multiplayer WebSocket server together.
//
//   npm start      production build (built automatically when sources changed) — the fast way to play
//   npm run dev    development server with hot reload (Turbopack, falls back to webpack) + route warm-up
//
// Set NO_TURBO=1 to force webpack in dev.
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const root = path.join(__dirname, "..");
const mode = process.argv[2] === "start" ? "start" : "dev";
const port = process.env.PORT || "3737";
const wsPort = process.env.WS_PORT || "3738";
const env = { ...process.env, NEXT_PUBLIC_WS_PORT: wsPort, WS_PORT: wsPort, NEXT_TELEMETRY_DISABLED: "1" };
const nextBin = require.resolve("next/dist/bin/next");
const t0 = Date.now();
const secs = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;

// ---------- production: build only when something changed ----------
function newestMtime(p) {
  let st;
  try { st = fs.statSync(p); } catch { return 0; }
  if (!st.isDirectory()) return st.mtimeMs;
  let m = st.mtimeMs;
  for (const f of fs.readdirSync(p)) if (f !== "node_modules" && f !== ".next") m = Math.max(m, newestMtime(path.join(p, f)));
  return m;
}
function ensureBuild() {
  let built = 0;
  try { built = fs.statSync(path.join(root, ".next", "BUILD_ID")).mtimeMs; } catch {}
  const src = Math.max(...["app", "components", "hooks", "lib", "variants", "public", "next.config.js", "package.json"].map((f) => newestMtime(path.join(root, f))));
  if (built && built > src) return;
  console.log(built ? "\n  Sources changed — rebuilding (a few seconds)…\n" : "\n  First run — building the app once (about a minute)…\n");
  const r = spawnSync(process.execPath, [nextBin, "build"], { stdio: "inherit", env, cwd: root });
  if (r.status !== 0) process.exit(r.status || 1);
}

// ---------- children ----------
const children = new Set();
let exiting = false;
const stop = (code = 0) => {
  if (exiting) return;
  exiting = true;
  children.forEach((c) => { try { c.kill(); } catch {} });
  process.exit(code);
};
const run = (args) => {
  const c = spawn(process.execPath, args, { stdio: "inherit", env, cwd: root });
  children.add(c);
  return c;
};
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

const get = (p) =>
  new Promise((resolve) => {
    const req = http.get({ host: "127.0.0.1", port, path: p, timeout: 120000 }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", () => resolve(0));
    req.on("timeout", () => { req.destroy(); resolve(0); });
  });

async function whenReady(isAlive) {
  while (isAlive()) {
    if ((await get("/")) >= 200) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

function banner() {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
  console.log(`\n  ✓ Ready in ${secs()}  →  http://localhost:${port}\n`);
  if (ips.length) {
    console.log("  On your network (multiplayer):");
    ips.forEach((ip) => console.log(`    http://${ip}:${port}`));
    console.log(`  Game server on port ${wsPort} — allow Node through your firewall if others can't connect.\n`);
  }
}

// game server (starts in well under a second)
const ws = run([path.join(root, "server", "multiplayer.mjs")]);
ws.on("exit", (code) => stop(code ?? 0));

if (mode === "start") {
  ensureBuild();
  const next = run([nextBin, "start", "-H", "0.0.0.0", "-p", port]);
  next.on("exit", (code) => stop(code ?? 0));
  whenReady(() => !exiting).then(() => !exiting && banner());
} else {
  let ready = false;
  const startDev = (turbo) => {
    const args = [nextBin, "dev", "-H", "0.0.0.0", "-p", port, ...(turbo ? ["--turbo"] : [])];
    console.log(`\n  Starting dev server (${turbo ? "Turbopack" : "webpack"})…`);
    const next = run(args);
    next.on("exit", (code) => {
      children.delete(next);
      if (exiting) return;
      if (turbo && !ready) {
        console.log("\n  Turbopack didn't start — falling back to webpack.\n");
        return startDev(false);
      }
      stop(code ?? 0);
    });
    whenReady(() => !exiting && children.has(next)).then(async (ok) => {
      if (!ok) return;
      ready = true;
      banner();
      // Compile every page now, in the background, so the first visit in the browser is instant.
      for (const p of ["/play/normal", "/play/multiplayer", "/play/premovechess"]) await get(p);
      console.log(`  (all pages warmed up in ${secs()})\n`);
    });
  };
  startDev(process.env.NO_TURBO !== "1");
}
