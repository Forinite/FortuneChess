"use client";

/** Server-connection status shared by the two multiplayer variants. */
export default function ConnectionNotice({ mp }) {
  if (mp.replaced) {
    return <p className="notice bad">This tab was replaced by another tab using the same session. Reload this page to continue.</p>;
  }
  if (mp.status === "open") return null;
  if (mp.everOpened) return <p className="notice">Connection lost — reconnecting…</p>;
  if (mp.status === "connecting") return <p className="notice">Connecting to the game server…</p>;
  return (
    <p className="notice bad">
      {process.env.NEXT_PUBLIC_WS_URL ? (
        <>Can&apos;t reach the game server. If it was idle it may be waking up — this page keeps retrying. Otherwise check that it is running.</>
      ) : (
        <>
          Can&apos;t reach the game server. Start the app with <code>npm run dev</code> or <code>npm start</code> (not plain{" "}
          <code>next dev</code>) and allow port 3738 through your firewall.
        </>
      )}
    </p>
  );
}
