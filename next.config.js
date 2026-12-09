const isolation = [
  // Cross-origin isolation is required for multi-threaded WASM (SharedArrayBuffer).
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
];

module.exports = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: isolation },
      // The engine files never change: let the browser keep them so the engine starts instantly next time.
      { source: "/engine/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};
