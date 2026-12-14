"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { toKg } from "@/lib/format";

export function DeleteLog({ id, label }: { id: number; label: string }) {
  const router = useRouter();
  return (
    <button
      className="shrink-0 text-[13px] text-slate"
      aria-label={`Delete ${label}`}
      onClick={async () => {
        await api(`/api/nutrition/log/${id}`, { method: "DELETE" }).catch(() => null);
        router.refresh();
      }}
    >
      Delete
    </button>
  );
}

export function MealActions({ date, meal, logIds, yesterday }: { date: string; meal: string; logIds: number[]; yesterday: string }) {
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 pb-3 text-[13px]">
      {logIds.length > 0 && !naming && (
        <button className="text-spruce" onClick={() => setNaming(true)}>
          Save as favorite
        </button>
      )}
      {naming && (
        <form
          className="flex w-full gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await api("/api/nutrition/misc", { body: { action: "save_favorite", name, logIds } })
              .then(() => setMsg("Saved."))
              .catch((er: Error) => setMsg(er.message));
            setNaming(false);
          }}
        >
          <input className="field flex-1 py-1.5 text-[15px]" value={name} onChange={(e) => setName(e.target.value)} placeholder="Usual breakfast" aria-label="Favorite name" autoFocus />
          <button className="btn-quiet py-1.5" disabled={!name.trim()}>
            Save
          </button>
        </form>
      )}
      {logIds.length === 0 && (
        <button
          className="text-spruce"
          onClick={async () => {
            const r = await api<unknown[]>("/api/nutrition/misc", { body: { action: "repeat", fromDate: yesterday, meal, toDate: date } }).catch((e: Error) => {
              setMsg(e.message);
              return null;
            });
            if (r && Array.isArray(r) && r.length === 0) setMsg(`Nothing logged for ${meal} yesterday.`);
            router.refresh();
          }}
        >
          Same as yesterday
        </button>
      )}
      {msg && <span className="text-slate">{msg}</span>}
    </div>
  );
}

export function WaterButtons({ date }: { date: string }) {
  const router = useRouter();
  const add = async (ml: number) => {
    await api("/api/nutrition/misc", { body: { action: "water", ml, date } }).catch(() => null);
    router.refresh();
  };
  return (
    <div className="flex gap-2">
      <button className="btn-quiet py-1.5" onClick={() => add(250)}>
        + Glass
      </button>
      <button className="btn-quiet py-1.5" onClick={() => add(500)}>
        + Bottle
      </button>
      <button className="px-2 text-[13px] text-slate" onClick={() => add(-250)} aria-label="Remove a glass">
        Undo
      </button>
    </div>
  );
}

export function WeightEntry({ units, date }: { units: "imperial" | "metric"; date: string }) {
  const router = useRouter();
  const [v, setV] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const n = Number(v);
        if (!n) return;
        try {
          await api("/api/nutrition/misc", { body: { action: "weight", weightKg: toKg(n, units), date } });
          setV("");
          setMsg("Logged. The trend matters more than any single day.");
          router.refresh();
        } catch (er) {
          setMsg((er as Error).message);
        }
      }}
    >
      <input className="field num w-28" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder={units === "imperial" ? "lb" : "kg"} aria-label={`Weight in ${units === "imperial" ? "pounds" : "kilograms"}`} />
      <button className="btn-quiet" disabled={!Number(v)}>
        Log weight
      </button>
      {msg && <span className="text-[13px] text-slate">{msg}</span>}
    </form>
  );
}

export function CanIHave() {
  const [q, setQ] = useState("");
  const [a, setA] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await api<{ answer: string | null }>("/api/nutrition/misc", { body: { action: "can_i_have", text: q } }).catch((er: Error) => ({ answer: er.message }));
        setA(r.answer ?? "I couldn't match that food. Try describing it simply, like \"2 slices of pepperoni pizza\".");
        setBusy(false);
      }}
    >
      <div className="flex gap-2">
        <input className="field flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="2 slices of pizza tonight?" aria-label="Can I have" />
        <button className="btn-quiet" disabled={busy || q.trim().length < 2}>
          Ask
        </button>
      </div>
      {a && (
        <p role="status" className="text-[15px]">
          {a}
        </p>
      )}
    </form>
  );
}
