"use client";
import { useState } from "react";
import Icon from "./Icon";

/** Room code + invite link. `pageId` = the /play/<id> route of the variant. */
export default function InviteBox({ room, addrs = [], pageId }) {
  const [copied, setCopied] = useState(false);
  const h = location.hostname;
  const local = h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  const host = local && addrs[0] ? addrs[0] : h;
  const link = `${location.protocol}//${host}${location.port ? `:${location.port}` : ""}/play/${pageId}?room=${room.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };
  return (
    <div className="card invite">
      <div className="card-title">Invite someone</div>
      <div className="codeboxes" aria-label={`Room code ${room.code}`}>
        {[...room.code].map((c, i) => <span key={i}>{c}</span>)}
      </div>
      <div className="row nowrap">
        <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
        <button type="button" className="btn secondary" onClick={copy}>
          <Icon name={copied ? "check" : "copy"} /> {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
