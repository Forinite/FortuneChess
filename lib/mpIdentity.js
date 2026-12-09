const hex = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Per-TAB identity (sessionStorage), so two tabs on one machine are two players.
 * A "Duplicate tab" copies sessionStorage, so we ask other tabs over a
 * BroadcastChannel whether they already use this token and mint a new one if so.
 */
export async function getIdentity() {
  let token = sessionStorage.getItem("mp_token");
  const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("mp_identity") : null;

  if (token && ch) {
    const taken = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(false), 250);
      ch.onmessage = (e) => {
        if (e.data?.type === "me" && e.data.token === token) {
          clearTimeout(timer);
          resolve(true);
        }
      };
      ch.postMessage({ type: "who", token });
    });
    if (taken) token = null;
  }
  if (!token) {
    token = hex();
    sessionStorage.setItem("mp_token", token);
    sessionStorage.removeItem("mp_name");
  }
  const mine = token;
  if (ch) {
    ch.onmessage = (e) => {
      if (e.data?.type === "who" && e.data.token === mine) ch.postMessage({ type: "me", token: mine });
    };
  }
  let name = sessionStorage.getItem("mp_name");
  if (!name) {
    name = `Player-${Math.floor(1000 + Math.random() * 9000)}`;
    sessionStorage.setItem("mp_name", name);
  }
  return { token, name, dispose: () => ch?.close() };
}

export const saveName = (n) => sessionStorage.setItem("mp_name", n);
