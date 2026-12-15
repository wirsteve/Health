"use client";
import { useState } from "react";
import { api } from "@/lib/client";

export function ConsentButtons(props: { clientId: string; redirectUri: string; codeChallenge: string; state?: string; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function answer(decision: "allow" | "deny") {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ redirect: string }>("/api/oauth/authorize", { body: { client_id: props.clientId, redirect_uri: props.redirectUri, code_challenge: props.codeChallenge, state: props.state, decision } });
      window.location.assign(r.redirect);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="mt-6 space-y-3">
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
      <button className="btn w-full" disabled={busy} onClick={() => answer("allow")}>
        {busy ? "Connecting…" : `Allow ${props.name}`}
      </button>
      <button className="btn-quiet w-full" disabled={busy} onClick={() => answer("deny")}>
        Don&apos;t allow
      </button>
    </div>
  );
}
