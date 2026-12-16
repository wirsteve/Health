"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

/** Removes every stored lab result after a confirmation. They come back only if he imports them again. */
export function LabDelete() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div>
      <button
        className="btn-quiet text-alert"
        disabled={busy}
        onClick={async () => {
          if (!confirm("Delete all lab results from the coach? Your health records in Apple Health aren't touched.")) return;
          setBusy(true);
          try {
            const r = await api<{ removed: number }>("/api/labs", { method: "DELETE" });
            setMsg(`Deleted ${r.removed} lab result${r.removed === 1 ? "" : "s"}.`);
            router.refresh();
          } catch {
            setMsg("Couldn't delete them. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        Delete lab results
      </button>
      {msg && (
        <p role="status" className="mt-1 text-[13px] text-slate">
          {msg}
        </p>
      )}
    </div>
  );
}
