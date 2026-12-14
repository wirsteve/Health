"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg(ok);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, msg, act };
}

export function RegeneratePlan({ weekStart }: { weekStart: string }) {
  const { busy, msg, act } = useAct();
  return (
    <span className="inline-flex items-center gap-3">
      <button className="btn-quiet" disabled={busy} onClick={() => act(() => api("/api/meals", { body: { action: "generate", weekStart } }), "New plan ready, and the grocery list was rebuilt.")}>
        {busy ? "Planning…" : "Make a new plan"}
      </button>
      {msg && <span className="text-[13px] text-slate">{msg}</span>}
    </span>
  );
}

export function UseRecipe({ weekStart, date, meal, slug }: { weekStart: string; date: string; meal: string; slug: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button
        className="btn-quiet py-1.5 text-[14px]"
        onClick={async () => {
          try {
            await api("/api/meals", { body: { action: "swap", weekStart, date, meal, slug } });
            router.push("/meals");
            router.refresh();
          } catch (e) {
            setErr((e as Error).message);
          }
        }}
      >
        Use this
      </button>
      {err && <span className="text-[13px] text-alert">{err}</span>}
    </>
  );
}

export function GroceryCheck({ weekStart, itemKey, checked, label, detail, warn }: { weekStart: string; itemKey: string; checked: boolean; label: string; detail: string; warn: boolean }) {
  const [on, setOn] = useState(checked);
  return (
    <label className="flex items-start gap-3 px-4 py-2.5">
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-spruce)]"
        checked={on}
        onChange={async (e) => {
          setOn(e.target.checked);
          await api("/api/meals", { body: { action: "grocery_check", weekStart, key: itemKey, checked: e.target.checked } }).catch(() => setOn(!e.target.checked));
        }}
      />
      <span className={on ? "text-mist line-through" : ""}>
        <span className="font-medium">{label}</span> <span className="num text-[15px] text-slate">{detail}</span>
        {warn && <span className="block text-[13px] text-slate">Check the label for nut warnings</span>}
      </span>
    </label>
  );
}

export function GroceryAdd({ weekStart }: { weekStart: string }) {
  const { busy, msg, act } = useAct();
  const [name, setName] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => api("/api/meals", { body: { action: "grocery_add", weekStart, name } }).then(() => setName("")));
      }}
    >
      <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add something else (coffee, diapers…)" aria-label="Add grocery item" />
      <button className="btn-quiet" disabled={busy || !name.trim()}>
        Add
      </button>
      {msg && <span className="text-[13px] text-alert">{msg}</span>}
    </form>
  );
}

export function GroceryRebuild({ weekStart }: { weekStart: string }) {
  const { busy, act } = useAct();
  return (
    <button className="btn-quiet" disabled={busy} onClick={() => act(() => api("/api/meals", { body: { action: "grocery_rebuild", weekStart } }))}>
      Rebuild from the plan and pantry
    </button>
  );
}

export function PantryAdd() {
  const { busy, msg, act } = useAct();
  const [name, setName] = useState("");
  const [expires, setExpires] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => api("/api/pantry", { body: { name, expiresOn: expires || null } }).then(() => (setName(""), setExpires(""))));
      }}
    >
      <div className="flex gap-2">
        <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Chicken thighs, rice, spinach…" aria-label="Pantry item" />
        <button className="btn-quiet" disabled={busy || !name.trim()}>
          Add
        </button>
      </div>
      <label className="flex items-center gap-2 text-[14px] text-slate">
        Use by (optional)
        <input type="date" className="field w-auto py-1.5" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      {msg && <p className="text-[13px] text-alert">{msg}</p>}
    </form>
  );
}

export function PantryRemove({ id, name }: { id: number; name: string }) {
  const { act } = useAct();
  return (
    <button className="text-[13px] text-slate" aria-label={`Remove ${name}`} onClick={() => act(() => api("/api/pantry", { method: "DELETE", body: { id } }))}>
      Used up
    </button>
  );
}

export function RecipeImport() {
  const router = useRouter();
  const [mode, setMode] = useState<"url" | "text">("url");
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
          const r = await api<{ recipe: { slug: string }; warnings?: string[] }>("/api/recipes", { body: mode === "url" ? { url: v } : { text: v } });
          router.push(`/meals/recipe/${r.recipe.slug}${r.warnings?.length ? `?warn=${encodeURIComponent(r.warnings.join(" "))}` : ""}`);
        } catch (er) {
          setMsg((er as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex gap-3 text-[14px]">
        <button type="button" className={mode === "url" ? "font-semibold text-ink" : "text-slate"} onClick={() => setMode("url")} aria-pressed={mode === "url"}>
          From a link
        </button>
        <button type="button" className={mode === "text" ? "font-semibold text-ink" : "text-slate"} onClick={() => setMode("text")} aria-pressed={mode === "text"}>
          Paste the text
        </button>
      </div>
      {mode === "url" ? (
        <input className="field" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder="https://…" aria-label="Recipe link" />
      ) : (
        <textarea className="field min-h-[8rem]" value={v} onChange={(e) => setV(e.target.value)} placeholder={"Title\n\nIngredients\n1 lb ground turkey\n…\n\nInstructions\n1. …"} aria-label="Recipe text" />
      )}
      <button className="btn w-full" disabled={busy || v.trim().length < 8}>
        {busy ? "Importing…" : "Import recipe"}
      </button>
      {msg && <p className="text-[14px] text-alert">{msg}</p>}
      <p className="hint text-[12px]">Nutrition is calculated only from ingredients the app recognizes; anything it can&apos;t match is flagged. Nut ingredients are flagged automatically.</p>
    </form>
  );
}

export function RecipeFeedback({ slug, favorite }: { slug: string; favorite: boolean }) {
  const [fav, setFav] = useState(favorite);
  return (
    <button
      className="btn-quiet"
      aria-pressed={fav}
      onClick={async () => {
        setFav(!fav);
        await api(`/api/recipes/${slug}`, { method: "PATCH", body: { favorite: !fav } }).catch(() => setFav(fav));
      }}
    >
      {fav ? "Saved to favorites" : "Save to favorites"}
    </button>
  );
}

export function LogServing({ recipeId, title, perServing, confidence, portion }: { recipeId: number; title: string; perServing: { kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG?: number | null; satFatG?: number | null; sodiumMg?: number | null; addedSugarG?: number | null }; confidence: "measured" | "label" | "database" | "estimate" | "photo_estimate"; portion: number }) {
  const { busy, msg, act } = useAct();
  const [p, setP] = useState(portion);
  const meal = new Date().getHours() < 15 ? "lunch" : "dinner";
  const s = (v?: number | null) => (v == null ? undefined : Math.round(v * p * 10) / 10);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select className="field w-auto py-1.5" value={p} onChange={(e) => setP(Number(e.target.value))} aria-label="Servings">
        {[0.5, 1, 1.5, 2].map((x) => (
          <option key={x} value={x}>
            {x} serving{x === 1 ? "" : "s"}
          </option>
        ))}
      </select>
      <button
        className="btn"
        disabled={busy}
        onClick={() =>
          act(
            () =>
              api("/api/nutrition/log", {
                body: {
                  meal,
                  method: "recipe",
                  items: [{ description: `${title} (${p} serving${p === 1 ? "" : "s"})`, quantity: p, unit: "serving", recipeId, kcal: Math.round(perServing.kcal * p), proteinG: s(perServing.proteinG)!, carbsG: s(perServing.carbsG)!, fatG: s(perServing.fatG)!, fiberG: s(perServing.fiberG), satFatG: s(perServing.satFatG), sodiumMg: s(perServing.sodiumMg), addedSugarG: s(perServing.addedSugarG), confidence }],
                },
              }),
            `Logged to ${meal}.`,
          )
        }
      >
        I ate this
      </button>
      {msg && <span className="text-[14px]">{msg}</span>}
    </div>
  );
}
