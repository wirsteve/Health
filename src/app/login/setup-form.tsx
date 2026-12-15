"use client";
import { useState } from "react";
import { api } from "@/lib/client";

export function SetupForm({ code }: { code: string }) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pass !== again) {
      setError("The two passphrases don't match.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/setup", { body: { code, passphrase: pass } });
      // Full load so the new session cookie is used for the next page.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/onboarding";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm font-medium">New passphrase</span>
        <input className="field" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Type it again</span>
        <input className="field" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </label>
      <p className="hint text-sm">At least 10 characters. A short sentence is easy to remember and hard to guess.</p>
      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}
      <button className="btn w-full" disabled={busy || !pass || !again}>
        {busy ? "Saving…" : "Set passphrase"}
      </button>
    </form>
  );
}
