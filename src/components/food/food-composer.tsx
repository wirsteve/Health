"use client";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Barcode, Search, Tag, Star, Type } from "lucide-react";
import { api } from "@/lib/client";
import { Chips } from "@/components/ui/choice";
import { BarcodeScanner } from "./barcode-scanner";
import { CONFIDENCE_LABEL, MEALS, defaultMeal, scaleItem, type LogItem, type Meal } from "./types";

type Mode = "type" | "search" | "scan" | "photo" | "label" | "saved";
type Method = "text" | "barcode" | "photo" | "label" | "search" | "favorite" | "repeat" | "restaurant";

interface Draft {
  item: LogItem;
  base: LogItem;
  factor: number;
}

const MODES: Array<{ id: Mode; label: string; icon: typeof Type }> = [
  { id: "type", label: "Describe", icon: Type },
  { id: "search", label: "Search", icon: Search },
  { id: "scan", label: "Barcode", icon: Barcode },
  { id: "photo", label: "Meal photo", icon: Camera },
  { id: "label", label: "Label photo", icon: Tag },
  { id: "saved", label: "Saved", icon: Star },
];

const FACTORS = [0.5, 1, 1.5, 2];

interface SearchResult {
  kind: "saved" | "common" | "usda";
  id: string;
  food: { name: string; brand: string | null; servingDesc: string; kcal: number; proteinG: number };
  logItem: LogItem;
  allergenNotes: string[];
}
interface Favorite {
  id: number;
  name: string;
  items: LogItem[];
}
interface Recent {
  id: number;
  description: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  satFatG: number | null;
  sodiumMg: number | null;
  addedSugarG: number | null;
  confidence: LogItem["confidence"];
  foodId: number | null;
}

export function FoodComposer({ date, llmVision, initialMeal }: { date: string; llmVision: boolean; initialMeal?: Meal }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("type");
  const [meal, setMeal] = useState<Meal>(initialMeal ?? defaultMeal());
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [method, setMethod] = useState<Method>("text");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notes, setNotes] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [saved, setSaved] = useState<{ favorites: Favorite[]; recent: Recent[] } | null>(null);
  const [hint, setHint] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function addDrafts(items: LogItem[], m: Method, extraWarnings: string[] = []) {
    setDrafts((d) => [...d, ...items.map((i) => ({ item: i, base: i, factor: 1 }))]);
    setMethod(m);
    if (extraWarnings.length) setWarnings((w) => [...new Set([...w, ...extraWarnings])]);
    setMsg(null);
  }

  async function run<T>(fn: () => Promise<T>) {
    setBusy(true);
    setMsg(null);
    try {
      return await fn();
    } catch (e) {
      setMsg((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function estimate() {
    const r = await run(() => api<{ items: LogItem[]; unmatched: string[]; allergenNotes: string[]; notes: string | null }>("/api/nutrition/preview", { body: { text } }));
    if (!r) return;
    addDrafts(r.items, /restaurant|chipotle|mcdonald|panera|subway|chick-fil-a|taco bell|starbucks|olive garden/i.test(text) ? "restaurant" : "text", r.allergenNotes);
    setUnmatched(r.unmatched);
    setNotes(r.notes);
    if (!r.items.length) setMsg(r.unmatched.length ? "I couldn't match that. Try simpler words (\"2 eggs, toast with butter\"), or use Search." : "Nothing recognized.");
  }

  async function search() {
    const r = await run(() => api<{ results: SearchResult[] }>(`/api/foods/search?q=${encodeURIComponent(q)}`));
    if (r) setResults(r.results);
  }

  const onCode = useCallback(async (code: string) => {
    setMode("type");
    setBusy(true);
    try {
      const r = await api<{ found: boolean; error?: string; logItem?: LogItem; allergen?: { safe: boolean; warnings: string[]; reminders: string[] } }>(`/api/foods/barcode/${code}`);
      if (!r.found || !r.logItem) {
        setMsg(r.error ?? "Product not found. Try a label photo or describe it.");
        return;
      }
      setDrafts((d) => [...d, { item: r.logItem!, base: r.logItem!, factor: 1 }]);
      setMethod("barcode");
      if (r.allergen) setWarnings((w) => [...new Set([...w, ...r.allergen!.warnings, ...r.allergen!.reminders])]);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  async function photo(file: File, kind: "meal" | "label") {
    const form = new FormData();
    form.set("image", file);
    form.set("mode", kind);
    if (hint) form.set("hint", hint);
    const r = await run(() => api<{ error?: string; items?: LogItem[]; notes?: string; allergenNotes?: string[]; logItem?: LogItem; allergen?: { warnings: string[]; reminders: string[] } }>("/api/foods/vision", { form }));
    if (!r) return;
    if (r.error) return setMsg(r.error);
    if (kind === "label" && r.logItem) addDrafts([r.logItem], "label", [...(r.allergen?.warnings ?? []), ...(r.allergen?.reminders ?? [])]);
    else if (r.items) {
      addDrafts(r.items, "photo", r.allergenNotes ?? []);
      setNotes(r.notes ?? null);
      if (!r.items.length) setMsg("No food recognized in that photo.");
    }
    setMode("type");
  }

  async function loadSaved() {
    const r = await run(() => api<{ favorites: Favorite[]; recent: Recent[] }>("/api/nutrition/misc"));
    if (r) setSaved(r);
  }

  async function save() {
    const items = drafts.map((d) => d.item);
    const r = await run(() => api("/api/nutrition/log", { body: { date, meal, method, items } }));
    if (r) {
      setDrafts([]);
      setWarnings([]);
      setNotes(null);
      setText("");
      setUnmatched([]);
      setResults(null);
      setMsg(`Added to ${meal}.`);
      router.refresh();
    }
  }

  async function logFavorite(id: number) {
    const r = await run(() => api("/api/nutrition/misc", { body: { action: "log_favorite", id, meal, date } }));
    if (r) {
      setMsg(`Added to ${meal}.`);
      router.refresh();
    }
  }

  const total = drafts.reduce((a, d) => ({ kcal: a.kcal + d.item.kcal, p: a.p + d.item.proteinG }), { kcal: 0, p: 0 });

  return (
    <section className="rounded-lg bg-paper p-4" aria-labelledby="log-title">
      <h2 id="log-title" className="text-[1.4rem]">
        Log food
      </h2>
      <div className="mt-2">
        <Chips options={MEALS} value={[meal]} onChange={(v) => setMeal((v[0] as Meal) ?? meal)} label="Meal" />
      </div>

      <div className="mt-3 flex gap-1 overflow-x-auto pb-1" role="tablist" aria-label="How to log">
        {MODES.filter((m) => llmVision || (m.id !== "photo" && m.id !== "label")).map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] ${mode === m.id ? "bg-ink text-paper" : "bg-wash text-ink"}`}
            onClick={() => {
              setMode(m.id);
              if (m.id === "saved" && !saved) void loadSaved();
            }}
          >
            <m.icon size={15} aria-hidden="true" />
            {m.label}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {mode === "type" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim().length > 1) void estimate();
            }}
          >
            <textarea className="field min-h-[4.5rem]" value={text} onChange={(e) => setText(e.target.value)} placeholder="2 eggs, a slice of whole wheat toast with butter, coffee with milk" aria-label="Describe what you ate" />
            <button className="btn mt-2 w-full" disabled={busy || text.trim().length < 2}>
              {busy ? "Working…" : "Estimate"}
            </button>
            {unmatched.length > 0 && <p className="hint mt-2 text-[14px]">Not recognized: {unmatched.join(", ")}. Try Search for those.</p>}
          </form>
        )}

        {mode === "search" && (
          <div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (q.trim().length > 1) void search();
              }}
            >
              <input className="field flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Greek yogurt, banana, turkey sandwich" aria-label="Search foods" />
              <button className="btn-quiet" disabled={busy || q.trim().length < 2}>
                Search
              </button>
            </form>
            {results && (
              <ul className="mt-2 divide-y divide-line">
                {results.length === 0 && <li className="py-2 text-slate">No matches. Try a simpler name, or describe it instead.</li>}
                {results.map((r) => (
                  <li key={`${r.kind}-${r.id}`}>
                    <button className="flex w-full items-start justify-between gap-3 py-2 text-left" onClick={() => addDrafts([r.logItem], "search", r.allergenNotes)}>
                      <span>
                        <span className="block font-medium">
                          {r.food.brand ? `${r.food.brand} ` : ""}
                          {r.food.name}
                        </span>
                        <span className="text-[13px] text-slate">
                          {r.food.servingDesc}
                          {r.kind === "usda" ? ", USDA" : r.kind === "saved" ? ", saved" : ""}
                        </span>
                        {r.allergenNotes.length > 0 && <span className="block text-[13px] text-alert">{r.allergenNotes[0]}</span>}
                      </span>
                      <span className="num shrink-0 text-[15px]">{Math.round(r.food.kcal)} kcal</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <SourceCredit />
          </div>
        )}

        {mode === "scan" && (
          <>
            <BarcodeScanner onCode={onCode} onClose={() => setMode("type")} />
            <SourceCredit />
          </>
        )}

        {(mode === "photo" || mode === "label") && (
          <div className="space-y-2">
            <p className="text-[15px] text-slate">{mode === "photo" ? "Take a photo from above with the whole plate in view. Portions from photos are rough estimates; adjust them before saving." : "Photograph the Nutrition Facts panel straight on, in good light. The ingredients and allergen statement help too."}</p>
            {mode === "photo" && <input className="field" value={hint} onChange={(e) => setHint(e.target.value)} placeholder="Optional: what is it? (e.g. homemade chili)" aria-label="Photo hint" />}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void photo(f, mode === "label" ? "label" : "meal");
                e.target.value = "";
              }}
            />
            <button className="btn w-full" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? "Reading photo…" : mode === "photo" ? "Take or choose meal photo" : "Take or choose label photo"}
            </button>
            <p className="hint text-[12px]">The photo is sent to your configured AI provider for this one request and is not stored.</p>
          </div>
        )}

        {mode === "saved" && (
          <div>
            {!saved && <p className="text-slate">Loading…</p>}
            {saved && saved.favorites.length === 0 && saved.recent.length === 0 && <p className="text-slate">Nothing saved yet. Foods you log show up here for one-tap repeats.</p>}
            {saved && saved.favorites.length > 0 && (
              <>
                <h3 className="mb-1 text-[15px] font-semibold">Favorites</h3>
                <ul className="mb-3 divide-y divide-line">
                  {saved.favorites.map((f) => (
                    <li key={f.id} className="flex items-center justify-between gap-3 py-2">
                      <span>
                        <span className="block font-medium">{f.name}</span>
                        <span className="num text-[13px] text-slate">{Math.round(f.items.reduce((a, i) => a + i.kcal, 0))} kcal</span>
                      </span>
                      <button className="btn-quiet" disabled={busy} onClick={() => logFavorite(f.id)}>
                        Add to {meal}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {saved && saved.recent.length > 0 && (
              <>
                <h3 className="mb-1 text-[15px] font-semibold">Recent</h3>
                <ul className="divide-y divide-line">
                  {saved.recent.map((r) => (
                    <li key={r.id}>
                      <button
                        className="flex w-full items-center justify-between gap-3 py-2 text-left"
                        onClick={() =>
                          addDrafts(
                            [{ description: r.description, foodId: r.foodId, kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, fiberG: r.fiberG ?? undefined, satFatG: r.satFatG ?? undefined, sodiumMg: r.sodiumMg ?? undefined, addedSugarG: r.addedSugarG ?? undefined, confidence: r.confidence }],
                            "repeat",
                          )
                        }
                      >
                        <span className="font-medium">{r.description}</span>
                        <span className="num shrink-0 text-[15px]">{Math.round(r.kcal)} kcal</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      {drafts.length > 0 && (
        <div className="mt-4 border-t border-line pt-3" aria-live="polite">
          <h3 className="text-[15px] font-semibold">Check before saving</h3>
          <ul className="mt-1 divide-y divide-line">
            {drafts.map((d, i) => (
              <li key={i} className="py-2">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium">{d.item.description}</span>
                  <button className="shrink-0 text-[13px] text-slate" aria-label={`Remove ${d.item.description}`} onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
                  <span className="num">
                    {d.item.kcal} kcal, {Math.round(d.item.proteinG)} g protein
                  </span>
                  <span className={d.item.confidence === "estimate" || d.item.confidence === "photo_estimate" ? "tag-estimate" : "text-slate"}>{CONFIDENCE_LABEL[d.item.confidence]}</span>
                </div>
                <div className="mt-1 flex gap-1" role="group" aria-label="Portion">
                  {FACTORS.map((f) => (
                    <button key={f} className={`num rounded-md px-2.5 py-1 text-[13px] ${d.factor === f ? "bg-ink text-paper" : "bg-wash"}`} onClick={() => setDrafts(drafts.map((x, j) => (j === i ? { ...x, factor: f, item: scaleItem(x.base, f) } : x)))}>
                      ×{f}
                    </button>
                  ))}
                </div>
                {d.item.uncertainty?.map((u) => (
                  <p key={u} className="mt-1 text-[13px] text-slate">
                    {u}
                  </p>
                ))}
              </li>
            ))}
          </ul>
          {warnings.length > 0 && (
            <ul className="mt-2 space-y-1 text-[14px]">
              {warnings.map((w) => (
                <li key={w} className={/peanut|tree nut|nut/i.test(w) && !/check the label|check labels/i.test(w) ? "font-semibold text-alert" : "text-slate"}>
                  {w}
                </li>
              ))}
            </ul>
          )}
          {notes && <p className="mt-2 text-[14px] text-slate">{notes}</p>}
          <button className="btn mt-3 w-full" disabled={busy} onClick={save}>
            Add {drafts.length} item{drafts.length === 1 ? "" : "s"} to {meal} (<span className="num">{Math.round(total.kcal)}</span> kcal)
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="mt-2 text-[15px]">
          {msg}
        </p>
      )}
    </section>
  );
}

/** Attribution required by the Open Food Facts ODbL licence; USDA data is public domain but credited too. */
function SourceCredit() {
  return (
    <p className="mt-2 text-[12px] text-slate">
      Product data from{" "}
      <a className="underline" href="https://world.openfoodfacts.org" target="_blank" rel="noopener noreferrer">
        Open Food Facts
      </a>{" "}
      (ODbL) and USDA FoodData Central. Check the package label; entries can be incomplete.
    </p>
  );
}
