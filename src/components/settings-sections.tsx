"use client";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { deviceTimeZone } from "@/lib/timezone";

function useSave() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(fn: () => Promise<unknown>, ok = "Saved.") {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { msg, busy, save, setMsg };
}

const Msg = ({ m }: { m: string | null }) =>
  m ? (
    <p role="status" className="text-[14px]">
      {m}
    </p>
  ) : null;

interface NotificationPrefs {
  morningTime: string;
  eveningTime: string;
  weeklyDay: number;
  weeklyTime: string;
  channels: { push: boolean; webhook: boolean };
  quietHours: { start: string; end: string };
}

export function NotificationSettings({ prefs, pushConfigured, vapidKey }: { prefs: NotificationPrefs; pushConfigured: boolean; vapidKey: string | null }) {
  const { msg, busy, save, setMsg } = useSave();
  const [p, setP] = useState(prefs);
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  async function enablePush() {
    if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setMsg("This browser can't receive push notifications. On iPhone, add the app to your Home Screen first (Share, then Add to Home Screen), then open it from there.");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return setMsg("Notifications weren't allowed. You can change this in your phone's settings.");
    const reg = await navigator.serviceWorker.ready;
    const raw = atob(vapidKey.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (vapidKey.length % 4)) % 4));
    const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    await save(async () => {
      await api("/api/notifications", { body: { action: "subscribe", subscription: { endpoint: j.endpoint, keys: j.keys } } });
      await api("/api/profile", { method: "PATCH", body: { notificationPrefs: { ...p, channels: { ...p.channels, push: true } } } });
    }, "Push notifications are on for this device.");
    setP({ ...p, channels: { ...p.channels, push: true } });
  }

  const time = (k: "morningTime" | "eveningTime" | "weeklyTime", label: string) => (
    <label className="flex items-center justify-between gap-3 py-2">
      <span>{label}</span>
      <input type="time" className="field w-auto py-1.5" value={p[k]} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
    </label>
  );

  return (
    <div className="space-y-1 text-[15px]">
      {time("morningTime", "Morning briefing")}
      {time("eveningTime", "Evening review")}
      <label className="flex items-center justify-between gap-3 py-2">
        <span>Weekly review day</span>
        <select className="field w-auto py-1.5" value={p.weeklyDay} onChange={(e) => setP({ ...p, weeklyDay: Number(e.target.value) })}>
          {days.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </label>
      {time("weeklyTime", "Weekly review time")}
      <div className="flex items-center justify-between gap-3 py-2">
        <span>Quiet hours</span>
        <span className="flex items-center gap-2">
          <input type="time" className="field w-auto py-1.5" value={p.quietHours.start} onChange={(e) => setP({ ...p, quietHours: { ...p.quietHours, start: e.target.value } })} aria-label="Quiet hours start" />
          to
          <input type="time" className="field w-auto py-1.5" value={p.quietHours.end} onChange={(e) => setP({ ...p, quietHours: { ...p.quietHours, end: e.target.value } })} aria-label="Quiet hours end" />
        </span>
      </div>
      <label className="flex items-center justify-between gap-3 py-2">
        <span>Also send to my webhook (e.g. ntfy, Home Assistant)</span>
        <input type="checkbox" className="h-5 w-5" checked={p.channels.webhook} onChange={(e) => setP({ ...p, channels: { ...p.channels, webhook: e.target.checked } })} />
      </label>
      <div className="flex flex-wrap gap-2 pt-2">
        <button className="btn" disabled={busy} onClick={() => save(() => api("/api/profile", { method: "PATCH", body: { notificationPrefs: p } }))}>
          Save notification settings
        </button>
        {pushConfigured ? (
          <button className="btn-quiet" disabled={busy} onClick={enablePush}>
            {p.channels.push ? "Re-enable push on this device" : "Turn on push for this device"}
          </button>
        ) : null}
        <button className="btn-quiet" disabled={busy} onClick={() => save(() => api("/api/notifications", { body: { action: "test" } }), "Test notification sent to every channel you've turned on.")}>
          Send a test notification
        </button>
        {pushConfigured ? null : (
          <p className="hint text-[13px]">Push needs VAPID keys in the server&apos;s .env (run pnpm gen-keys). Briefings always appear in the app.</p>
        )}
      </div>
      <Msg m={msg} />
    </div>
  );
}

interface Integration {
  id: string;
  enabled: boolean;
  status: string;
  permissions: Record<string, boolean>;
  lastSyncAt: string | Date | null;
  lastError: string | null;
}

const PERMISSION_LABEL: Record<string, string> = {
  readWorkouts: "Import my workout history",
  readClasses: "Browse the class library for recommendations",
  manageStack: "Add recommended classes to my Peloton stack",
  search: "Search USDA FoodData Central",
  barcodeLookup: "Look up barcodes in Open Food Facts",
  coachChat: "Use AI for coach chat and briefing notes",
  textEstimates: "Send unmatched food descriptions to the AI for estimates",
  photoEstimates: "Send meal and label photos to the AI for estimates",
  shareNutritionSummaries: "Share nutrition summaries with the AI",
  shareTrainingSummaries: "Share training summaries with the AI",
  shareHealthConditions: "Share my private health notes with the AI",
  ingest: "Accept data from the Apple Health shortcut",
  send: "Send notifications to my webhook",
  readTraining: "Let Claude read my plan and workouts",
  readHealth: "Let Claude read my weight, sleep, steps and heart rate",
  readNutrition: "Let Claude read my food log and targets",
};
const INTEGRATION_LABEL: Record<string, string> = { peloton: "Peloton", usda: "USDA FoodData Central", openfoodfacts: "Open Food Facts", llm: "AI provider", apple_health: "Apple Health", webhook: "Webhook", claude: "Claude app" };

export function PermissionToggles({ integrations }: { integrations: Integration[] }) {
  const router = useRouter();
  const [state, setState] = useState(integrations);
  const [err, setErr] = useState<string | null>(null);
  async function toggle(id: string, key: string, value: boolean) {
    setState((s) => s.map((i) => (i.id === id ? { ...i, permissions: { ...i.permissions, [key]: value } } : i)));
    try {
      await api("/api/integrations", { method: "PATCH", body: { id, permissions: { [key]: value } } });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  }
  return (
    <div className="space-y-4">
      {state.map((i) => (
        <div key={i.id}>
          <h3 className="text-[15px] font-semibold">{INTEGRATION_LABEL[i.id] ?? i.id}</h3>
          {i.lastError && <p className="text-[13px] text-alert">{i.lastError}</p>}
          <ul>
            {Object.entries(i.permissions).map(([k, v]) => (
              <li key={k}>
                <label className="flex items-center justify-between gap-3 py-1.5 text-[15px]">
                  <span>{PERMISSION_LABEL[k] ?? k}</span>
                  <input type="checkbox" role="switch" className="h-5 w-5 shrink-0 accent-[var(--color-spruce)]" checked={v} onChange={(e) => toggle(i.id, k, e.target.checked)} />
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Msg m={err} />
    </div>
  );
}

export function PelotonSettings({ connected, mode, username, lastSyncAt, catalogCount, catalogRefreshedAt = null, timeZone }: { connected: boolean; mode: string; username: string | null; lastSyncAt: string | null; catalogCount: number; catalogRefreshedAt?: string | null; timeZone: string }) {
  const { msg, busy, save, setMsg } = useSave();
  const [form, setForm] = useState({ username: "", password: "" });
  const [token, setToken] = useState("");
  const [method, setMethod] = useState<"password" | "token" | "csv">("password");

  async function act(body: Record<string, unknown>, ok: string) {
    await save(async () => {
      const r = await api<{ ok?: boolean; error?: string; imported?: number; count?: number }>("/api/peloton", { body });
      if (r && r.ok === false) throw new Error(r.error ?? "That didn't work.");
      return r;
    }, ok);
  }

  return (
    <div className="space-y-3 text-[15px]">
      {mode === "fixture" && <p className="rounded-md bg-wash p-3 text-[14px]">Demo mode: the server runs with PELOTON_MODE=fixture, so classes and workouts are sample data, not real Peloton content. Set PELOTON_MODE=live in .env to use your account.</p>}
      {connected ? (
        <>
          <p>
            Connected{username ? ` as ${username}` : ""}. {lastSyncAt ? `Last sync ${new Date(lastSyncAt).toLocaleString("en-US", { timeZone, dateStyle: "medium", timeStyle: "short" })}.` : ""} {catalogCount} classes in the local library{catalogRefreshedAt ? `, fully refreshed ${new Date(catalogRefreshedAt).toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric" })}` : ""}. It refreshes by itself every day.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-quiet" disabled={busy} onClick={() => act({ action: "sync" }, "Workouts synced.")}>
              Sync workouts
            </button>
            <button className="btn-quiet" disabled={busy} onClick={() => act({ action: "catalog" }, "Class library refreshed.")}>
              Refresh class library
            </button>
            <button className="btn-quiet" disabled={busy} onClick={() => act({ action: "disconnect" }, "Disconnected. Stored tokens were deleted.")}>
              Disconnect
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex gap-3 text-[14px]" role="tablist">
            {(["password", "token", "csv"] as const).map((m) => (
              <button key={m} role="tab" aria-selected={method === m} className={method === m ? "font-semibold text-ink" : "text-slate"} onClick={() => setMethod(m)}>
                {m === "password" ? "Sign in" : m === "token" ? "Session token" : "CSV file"}
              </button>
            ))}
          </div>
          {method === "password" && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void act({ action: "connect", username: form.username, password: form.password }, "Connected.").then(() => setForm({ username: "", password: "" }));
              }}
            >
              <input className="field" autoComplete="username" placeholder="Peloton email or username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} aria-label="Peloton username" />
              <input className="field" type="password" autoComplete="current-password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} aria-label="Peloton password" />
              <button className="btn w-full" disabled={busy || !form.username || !form.password}>
                Connect Peloton
              </button>
              <p className="hint text-[12px]">Your password is sent once to Peloton to get a session and is never stored. Only the encrypted session token is kept. This uses Peloton&apos;s unofficial API, which can change or stop working.</p>
            </form>
          )}
          {method === "token" && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void act({ action: "connect_token", token }, "Connected.").then(() => setToken(""));
              }}
            >
              <textarea className="field" placeholder="Paste a Peloton access token" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Peloton token" />
              <button className="btn w-full" disabled={busy || token.length < 20}>
                Connect with token
              </button>
              <p className="hint text-[12px]">Use this if sign-in is blocked (for example by two-factor login). See INTEGRATIONS.md for how to get a token.</p>
            </form>
          )}
          {method === "csv" && (
            <div className="space-y-2">
              <input
                type="file"
                accept=".csv,text/csv"
                className="block text-[14px]"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 10 * 1024 * 1024) return setMsg("That file is too large (10 MB max).");
                  await act({ action: "csv", text: await f.text() }, "Workout history imported.");
                }}
                aria-label="Peloton workouts CSV"
              />
              <p className="hint text-[12px]">On the Peloton website: Profile, Workouts, Download Workouts. Imports never create duplicates.</p>
            </div>
          )}
        </>
      )}
      <Msg m={msg} />
    </div>
  );
}

const HEALTH_KIND_LABEL: Record<string, string> = {
  weight: "weight", steps: "steps", sleep_hours: "sleep", sleep_deep_h: "deep sleep", sleep_rem_h: "REM sleep", resting_hr: "resting heart rate", hrv_sdnn: "heart rate variability",
  active_kcal: "active calories", resting_kcal: "resting calories", exercise_min: "exercise minutes", stand_hours: "stand hours", distance_km: "walking distance",
  walking_hr: "walking heart rate", hr_recovery: "cardio recovery", resp_rate: "breathing rate", spo2_pct: "blood oxygen", wrist_temp_c: "wrist temperature",
  bp_systolic: "blood pressure", bp_diastolic: "blood pressure", lean_mass_kg: "lean mass", waist_cm: "waist", vo2max: "cardio fitness", body_fat_pct: "body fat",
  diet_kcal: "food calories", diet_protein_g: "protein", diet_carbs_g: "carbs", diet_fat_g: "fat", diet_fiber_g: "fiber", diet_sodium_mg: "sodium", diet_satfat_g: "saturated fat",
  diet_sugar_g: "sugar", diet_water_ml: "water", workouts: "workouts",
};

/** Plain-language list of what arrived: "weight, steps and sleep". */
function kindsText(kinds: string[]): string {
  const names = kinds.filter((k) => HEALTH_KIND_LABEL[k]).map((k) => HEALTH_KIND_LABEL[k]!).filter((n, i, all) => all.indexOf(n) === i);
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-[13px] text-slate">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md bg-wash px-2 py-1.5 text-[13px]">{value}</code>
        <button
          type="button"
          className="btn-quiet shrink-0"
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={async () => {
            await navigator.clipboard?.writeText(value).catch(() => undefined);
            setDone(true);
            setTimeout(() => setDone(false), 2000);
          }}
        >
          {done ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export interface HealthLinkView {
  configured: boolean;
  fromServerSetting: boolean;
  lastReceived: string | null;
  lastKinds: string[];
}

/**
 * Apple Health: automatic sync through an iPhone Shortcut (a key made here,
 * shown once), plus the one-off export upload.
 */
export function AppleHealthImport({ link }: { link: HealthLinkView }) {
  const { msg, busy, save } = useSave();
  const [made, setMade] = useState<{ key: string; url: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [withLabs, setWithLabs] = useState(false);
  const router = useRouter();

  async function keyAction(action: "create" | "revoke") {
    setWorking(true);
    setNote(null);
    try {
      const r = await api<{ key?: string; url?: string }>("/api/integrations/apple-health", { body: { action } });
      setMade(r.key && r.url ? { key: r.key, url: r.url } : null);
      setNote(action === "create" ? "Key made. Copy it into the shortcut now: it is shown only once." : "Automatic sync is off. The old shortcut can no longer send data.");
      router.refresh();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  const what = link.lastKinds.length ? `: ${kindsText(link.lastKinds)}` : "";
  const status = !link.configured
    ? link.lastReceived
      ? `Sync is off. Last data received ${link.lastReceived}.`
      : "Not connected yet."
    : link.lastReceived
      ? `Connected. Last data received ${link.lastReceived}${what}.`
      : "Waiting for the first data from your iPhone.";

  return (
    <div className="space-y-4 text-[15px]">
      <div className="space-y-2">
        <h3 className="font-semibold">Sync every evening</h3>
        <p role="status" aria-label="Apple Health sync status" className={link.configured && link.lastReceived ? "text-ink" : "text-slate"}>
          {status}
        </p>
        <p className="text-slate">
          A web app can&apos;t read Apple Health by itself, so something on your iPhone has to send your steps, weight, sleep, resting heart rate and, if you use a food app, calories and protein here. The easiest way is the Health Auto Export app (paid): you paste two things and tick boxes. The free way is a Shortcut you build once, in about five minutes.
        </p>
        {!made && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={link.configured ? "btn-quiet" : "btn"} disabled={working} onClick={() => keyAction("create")}>
              {link.configured ? "Make a new key" : "Set up automatic sync"}
            </button>
            {link.configured && !link.fromServerSetting && (
              <button type="button" className="btn-quiet" disabled={working} onClick={() => keyAction("revoke")}>
                Turn off sync
              </button>
            )}
          </div>
        )}
        {link.configured && !made && <p className="hint text-[13px]">Making a new key stops the old one working; put the new key in your shortcut.</p>}
        {note && (
          <p role="status" className="text-[14px]">
            {note}
          </p>
        )}
        {made && (
          <div className="space-y-3 rounded-lg border border-line p-3">
            <CopyRow label="Address" value={made.url} />
            <CopyRow label="Key" value={`Bearer ${made.key}`} />
            <p className="hint text-[13px]">Keep the key private: anyone with it can add health numbers to this app. It can&apos;t read anything.</p>
            <SyncChoices />
            <button type="button" className="btn-quiet" onClick={() => setMade(null)}>
              Done
            </button>
          </div>
        )}
        {!made && link.configured && (
          <details className="text-[14px]">
            <summary className="cursor-pointer py-1 font-medium">How to build the shortcut</summary>
            <p className="hint my-2 text-[13px]">You&apos;ll need the address and key: tap Make a new key to see them.</p>
            <SyncChoices />
          </details>
        )}
      </div>

      <div className="space-y-2 border-t border-line pt-3">
        <h3 className="font-semibold">Lab results, or history without Health Auto Export</h3>
        <p>
          Your daily numbers, workouts and past year come through Health Auto Export on their own. Lab results from Health Records are the exception: Apple only includes them in its full export file. To add them: on iPhone open the Health app, tap your picture, then Export All Health Data, save it to Files and choose the export.zip here. Your phone reads the file; only the numbers are sent, never the file.
        </p>
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" className="mt-1" checked={withLabs} onChange={(e) => setWithLabs(e.target.checked)} disabled={busy} />
          <span>
            Also bring in lab results from Health Records. They&apos;re stored encrypted, shown only to you under Progress → Lab results, and never used to change your training or food targets.
          </span>
        </label>
        <input
          type="file"
          accept=".zip,.xml,application/zip,text/xml"
          disabled={busy}
          className="block text-[14px]"
          aria-label="Apple Health export"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            await save(async () => {
              try {
                setProgress("Reading the file on this phone…");
                const { importAppleHealthExport } = await import("@/integrations/apple-health");
                let read = 0;
                let shown = 0;
                async function* chunks(): AsyncGenerator<Uint8Array> {
                  const reader = f!.stream().getReader();
                  for (;;) {
                    const { done, value } = await reader.read();
                    if (done) return;
                    read += value.length;
                    if (read - shown > 8 * 1048576) {
                      shown = read;
                      setProgress(`Reading ${Math.round(read / 1048576)} of ${Math.round(f!.size / 1048576)} MB…`);
                    }
                    yield value;
                  }
                }
                const { labs, ...parsed } = await importAppleHealthExport(chunks(), { since: new Date(Date.now() - 365 * 86_400_000), labs: withLabs });
                setProgress("Sending the daily numbers…");
                const r = await api<{ weights: number; metrics: number; workouts: number }>("/api/import/apple-health", { body: { ...parsed, workouts: parsed.workouts.map((w) => ({ ...w, startedAt: w.startedAt.toISOString() })) } });
                let labText = "";
                if (withLabs) {
                  const l = labs?.length ? await api<{ added: number }>("/api/labs", { body: { labs } }) : { added: 0 };
                  labText = labs?.length ? ` Lab results: ${labs.length} found, ${l.added} new.` : " No lab results were in the file; Health Records may not be set up in the Health app.";
                }
                setProgress(`Brought in ${r.weights} weigh-ins, ${r.metrics} daily numbers and ${r.workouts} workouts.${labText}`);
              } catch (err) {
                setProgress(null);
                throw new Error(`That file couldn't be brought in: ${(err as Error).message}. Choose the export.zip the Health app made.`);
              }
            }, "Apple Health history imported.");
            e.target.value = "";
          }}
        />
        {progress && <p className="text-slate">{progress}</p>}
        <Msg m={msg} />
      </div>
    </div>
  );
}

/** Two ways to send Health data: the paid app (fewest steps) or the free Shortcut. */
function SyncChoices() {
  return (
    <div className="space-y-2">
      <details className="text-[14px]" open>
        <summary className="cursor-pointer py-1 font-medium">Easiest: the Health Auto Export app</summary>
        <AutoExportSteps />
      </details>
      <details className="text-[14px]">
        <summary className="cursor-pointer py-1 font-medium">Free: build a Shortcut</summary>
        <ShortcutSteps />
      </details>
    </div>
  );
}

/** Health Auto Export's REST API automation, which this server already reads. */
function AutoExportSteps() {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-[14px]">
      <li>
        Install <b>Health Auto Export</b> from the App Store. Sending to a web address needs its paid upgrade; check the current price in the app.
      </li>
      <li>Open it and allow access to Health when asked.</li>
      <li>
        Go to <b>Automations</b>, tap +, and choose <b>REST API</b>.
      </li>
      <li>Paste the address into the URL field.</li>
      <li>
        Under Headers, add one: name <code>Authorization</code>, value the key (it starts with &ldquo;Bearer&rdquo;).
      </li>
      <li>
        Data type: Health Metrics. The simplest choice is to select all metrics: the coach keeps only the ones it uses and ignores the rest. To pick by hand, choose Step Count, Weight &amp; Body Mass, Body Fat Percentage, Lean Body Mass, Waist Circumference, Resting Heart Rate, Heart Rate Variability, Walking Heart Rate Average, Cardio Recovery, VO2 Max, Blood Pressure, Blood Oxygen, Respiratory Rate, Sleeping Wrist Temperature, Sleep Analysis, Active Energy, Resting Energy, Exercise Time, Stand Hours and Walking + Running Distance, plus Dietary Energy, Protein, Carbohydrates, Fat, Fiber, Saturated Fat, Sugar, Sodium and Water if you log food in MyFitnessPal or a similar app.
      </li>
      <li>
        Format JSON, version 2 if it asks, Summarize Data on and Time Grouping by day. Date Range: <b>Default</b> (yesterday and today, so a missed day fills itself in). Sync Frequency: every 1 hour. Turn on <b>Batch Requests</b>.
      </li>
      <li>Turn the automation on and tap Run Now once. Reload this page: the status above should say Connected.</li>
      <li>
        Then send your past year once: open the saved automation (not its Edit screen) and tap <b>Manual Upload</b>, set Start to a year ago and End to today, and tap <b>Begin Export</b>. The coach shows the exact dates above until it arrives.
      </li>
      <li>
        For workouts (your Peloton rides and classes reach Apple Health on their own): make a second automation the same way, with the same address and header, but Data type <b>Workouts</b>. Each workout then ticks off the matching planned session.
      </li>
    </ol>
  );
}

/** The Shortcut, step by step, in the words the Shortcuts app uses. */
function ShortcutSteps() {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-[14px]">
      <li>Open the Shortcuts app, tap +, and name the shortcut &ldquo;Send to coach&rdquo;.</li>
      <li>
        Add <b>Find Health Samples</b>: Type is Steps, Start Date is Today. Then add <b>Calculate Statistics</b> and choose Sum.
      </li>
      <li>
        Add <b>Find Health Samples</b> again: Type is Weight, Start Date is Today, Sort by Start Date, Latest First, Limit 1. (&ldquo;Today&rdquo; matters: on a day you skip the scale, nothing is sent instead of an old weight.)
      </li>
      <li>
        Add it once more: Type is Resting Heart Rate, Start Date is Today, Sort by Start Date, Latest First, Limit 1.
      </li>
      <li>
        For sleep, add <b>Find Health Samples</b>: Type is Sleep Analysis, Start Date is in the last 1 day, Value is not In Bed, Value is not Awake. Add <b>Get Details of Health Sample</b> and choose Duration, then <b>Calculate Statistics</b> with Sum.
      </li>
      <li>
        If you log food in MyFitnessPal or another app that writes to Health: add <b>Find Health Samples</b> with Type Dietary Energy, Start Date is Today, then <b>Calculate Statistics</b> with Sum. Do the same for Protein. Skip this step if you don&apos;t.
      </li>
      <li>
        Add <b>Get Contents of URL</b>. Paste the address. Tap Show More: Method POST, Request Body JSON. Add a text field named <code>key</code> and paste the key into it. Then add text fields <code>steps</code>, <code>weight</code>, <code>resting_hr</code> and <code>sleep</code>, plus <code>calories</code> and <code>protein</code> if you did the food step, and fill each with the matching result from the steps above (tap the field, then Select Variable). No headers are needed.
      </li>
      <li>Tap the play button. Allow access to Health when asked. You should see &ldquo;ok&rdquo;, and the status above changes after you reload this page.</li>
      <li>
        In the Automation tab, tap +, choose Time of Day, set 9:00 PM Daily, choose Run Immediately, and pick &ldquo;Send to coach&rdquo;.
      </li>
    </ol>
  );
}

export function ClearanceToggle({ obtained }: { obtained: boolean }) {
  const { msg, busy, save } = useSave();
  return (
    <div className="space-y-2">
      <label className="flex items-center justify-between gap-3 text-[15px]">
        <span>My doctor has cleared me for exercise</span>
        <input type="checkbox" className="h-5 w-5" checked={obtained} disabled={busy} onChange={(e) => save(() => api("/api/private-health/clearance", { body: { obtained: e.target.checked } }), e.target.checked ? "Clearance recorded. Your plan was updated." : "Clearance removed.")} />
      </label>
      <Msg m={msg} />
    </div>
  );
}

export function ClinicianTargets({ current }: { current: { sodiumMaxMg?: number; caloriesMin?: number; proteinMaxG?: number; satFatMaxPctKcal?: number; note?: string } }) {
  const { msg, busy, save } = useSave();
  const [v, setV] = useState({ sodiumMaxMg: current.sodiumMaxMg?.toString() ?? "", caloriesMin: current.caloriesMin?.toString() ?? "", proteinMaxG: current.proteinMaxG?.toString() ?? "", note: current.note ?? "" });
  const num = (s: string) => (s.trim() ? Number(s) : undefined);
  return (
    <form
      className="space-y-2 text-[15px]"
      onSubmit={(e) => {
        e.preventDefault();
        void save(() => api("/api/profile", { method: "PATCH", body: { clinicianTargets: { sodiumMaxMg: num(v.sodiumMaxMg), caloriesMin: num(v.caloriesMin), proteinMaxG: num(v.proteinMaxG), note: v.note || undefined } } }), "Saved. Targets recalculated.");
      }}
    >
      <p className="text-slate">If your doctor or dietitian gave you specific limits, enter them here. They always override the app&apos;s calculations.</p>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-[13px]">
          Sodium max (mg)
          <input className="field num" inputMode="numeric" value={v.sodiumMaxMg} onChange={(e) => setV({ ...v, sodiumMaxMg: e.target.value })} />
        </label>
        <label className="text-[13px]">
          Calories min
          <input className="field num" inputMode="numeric" value={v.caloriesMin} onChange={(e) => setV({ ...v, caloriesMin: e.target.value })} />
        </label>
        <label className="text-[13px]">
          Protein max (g)
          <input className="field num" inputMode="numeric" value={v.proteinMaxG} onChange={(e) => setV({ ...v, proteinMaxG: e.target.value })} />
        </label>
      </div>
      <input className="field" placeholder="Note (e.g. from Dr. visit on March 3)" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} aria-label="Clinician note" />
      <button className="btn-quiet" disabled={busy}>
        Save clinician limits
      </button>
      <Msg m={msg} />
    </form>
  );
}

export function MemoryList({ memories }: { memories: Array<{ id: number; content: string; kind: string }> }) {
  const { msg, busy, save } = useSave();
  const [text, setText] = useState("");
  return (
    <div className="space-y-2 text-[15px]">
      {memories.length === 0 && <p className="text-slate">Nothing remembered yet. Tell the coach &quot;remember that I don&apos;t like mushrooms&quot;, or add it here.</p>}
      <ul className="divide-y divide-line">
        {memories.map((m) => (
          <li key={m.id} className="flex items-start justify-between gap-3 py-2">
            <span>{m.content}</span>
            <button className="shrink-0 text-[13px] text-slate" disabled={busy} onClick={() => save(() => api("/api/memories", { method: "DELETE", body: { id: m.id } }), "Forgotten.")}>
              Forget
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save(() => api("/api/memories", { body: { content: text } }).then(() => setText("")), "Remembered.");
        }}
      >
        <input className="field flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Something the coach should know" aria-label="New memory" />
        <button className="btn-quiet" disabled={busy || text.trim().length < 2}>
          Add
        </button>
      </form>
      <Msg m={msg} />
    </div>
  );
}

const SCOPES = [
  { id: "coach", label: "Coach chat and memories" },
  { id: "nutrition", label: "Food logs, weights and targets" },
  { id: "training", label: "Workouts, check-ins and plans" },
  { id: "health", label: "Private health information" },
  { id: "integrations", label: "Connected accounts and tokens" },
  { id: "everything", label: "Everything (start over)" },
];

export function PrivacyControls() {
  const router = useRouter();
  const [scope, setScope] = useState("coach");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="space-y-3 text-[15px]">
      <a href="/api/privacy" className="btn-quiet inline-block" download>
        Download all my data (JSON)
      </a>
      <p className="hint text-[13px]">The export never includes passwords, tokens or API keys.</p>
      <form
        className="space-y-2 rounded-lg border border-alert/40 p-3"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api("/api/privacy", { body: { scope, confirm } });
            setMsg("Deleted.");
            setConfirm("");
            if (scope === "everything") router.replace("/onboarding");
            else router.refresh();
          } catch (er) {
            setMsg((er as Error).message);
          }
        }}
      >
        <label className="block">
          <span className="mb-1 block font-medium">Delete data</span>
          <select className="field" value={scope} onChange={(e) => setScope(e.target.value)}>
            {SCOPES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <input className="field" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm" autoCapitalize="characters" />
        <button className="btn bg-alert" disabled={confirm !== "DELETE"}>
          Delete permanently
        </button>
        <Msg m={msg} />
      </form>
    </div>
  );
}

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      className="btn-quiet"
      onClick={async () => {
        await api("/api/auth/logout", { body: {} }).catch(() => null);
        router.replace("/login");
      }}
    >
      Sign out
    </button>
  );
}

export function SignedInDevices({ sessions }: { sessions: Array<{ id: string; device: string; lastSeen: string; current: boolean }> }) {
  const { msg, busy, save } = useSave();
  const others = sessions.filter((s) => !s.current);
  return (
    <div>
      <ul className="divide-y divide-line text-[15px]" aria-label="Signed-in devices">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2">
            <div>
              <p>
                {s.device}
                {s.current && <span className="ml-2 text-[13px] text-slate">This device</span>}
              </p>
              <p className="hint text-[13px]">Last active {s.lastSeen}</p>
            </div>
            {!s.current && (
              <button className="btn-quiet" disabled={busy} aria-label={`Sign out ${s.device}`} onClick={() => save(() => api("/api/sessions", { body: { action: "end", id: s.id } }), "Signed out.")}>
                Sign out
              </button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <button className="btn-quiet mt-3" disabled={busy} onClick={() => save(() => api("/api/sessions", { body: { action: "end-others" } }), "Signed out of every other device.")}>
          Sign out of all other devices
        </button>
      )}
      {others.length === 0 && <p className="hint mt-2 text-[13px]">No other devices are signed in.</p>}
      <Msg m={msg} />
    </div>
  );
}

export interface ConnectedAppView {
  id: string;
  name: string;
  connected: string;
  lastUsed: string | null;
}

/** Let the Claude app read this coach's data (an MCP connector). Off until the owner presses Allow. */
export function ClaudeConnector({ url, enabled, apps }: { url: string; enabled: boolean; apps: ConnectedAppView[] }) {
  const { msg, busy, save } = useSave();
  const on = enabled && apps.length > 0;
  return (
    <div className="space-y-4 text-[15px]">
      <p>Ask Claude about your real numbers, for example &ldquo;how did my rides go this month?&rdquo;. Claude can read your plan, workouts, weight, sleep and food here; it can&apos;t change anything.</p>
      <p role="status" aria-label="Claude connector status" className="font-medium">
        {on ? `Connected: ${apps.map((a) => a.name).join(", ")}.` : enabled ? "On, waiting for Claude to sign in." : "Off. Nothing is shared with Claude."}
      </p>
      {apps.length > 0 && (
        <ul className="divide-y divide-line" aria-label="Connected Claude apps">
          {apps.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-2">
              <div>
                <p>{a.name}</p>
                <p className="hint text-[13px]">
                  Connected {a.connected}
                  {a.lastUsed ? `, last read ${a.lastUsed}` : ", not used yet"}
                </p>
              </div>
              <button className="btn-quiet" disabled={busy} aria-label={`Disconnect ${a.name}`} onClick={() => save(() => api("/api/integrations/claude", { body: { action: "disconnect", id: a.id } }), "Disconnected.")}>
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2">
        <h3 className="text-[15px] font-semibold">Set it up once</h3>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>On claude.ai, open Settings, then Connectors, and choose Add custom connector. (Custom connectors need a paid Claude plan.)</li>
          <li>Name it &ldquo;Fitness coach&rdquo; and paste this address:</li>
        </ol>
        <CopyRow label="Address" value={url} />
        <ol start={3} className="list-decimal space-y-1.5 pl-5">
          <li>Choose Connect. This coach&apos;s sign-in page opens; press Allow.</li>
          <li>The connector then works in the Claude app on your phone too. Turn it on in a chat from the tools menu.</li>
        </ol>
      </div>
      <p className="hint text-[13px]">What Claude reads goes to Anthropic under your Claude account&apos;s settings. Your private health notes are never shared. Choose what it may read under &ldquo;What each connection may do&rdquo;.</p>
      {enabled && (
        <button className="btn-quiet" disabled={busy} onClick={() => save(() => api("/api/integrations/claude", { body: { action: "off" } }), "Turned off. Claude can no longer read anything.")}>
          Turn off and disconnect everything
        </button>
      )}
      <Msg m={msg} />
    </div>
  );
}

const noSubscribe = () => () => undefined;

/** The zone days and reminders follow, with a one-tap fix when this phone is somewhere else. */
export function TimezoneSetting({ current }: { current: string }) {
  const { msg, busy, save } = useSave();
  const device = useSyncExternalStore(noSubscribe, deviceTimeZone, () => null);
  const set = (timezone: string) => save(() => api("/api/profile", { method: "PATCH", body: { timezone } }), `Time zone set to ${timezone.replace(/_/g, " ")}.`);
  return (
    <div className="space-y-2 text-[15px]">
      <p>
        Time zone: <b>{current.replace(/_/g, " ")}</b>. Your day, reminders and Apple Health totals follow it.
      </p>
      {device && device !== current && (
        <button type="button" className="btn-quiet" disabled={busy} onClick={() => set(device)}>
          Use this phone&apos;s time zone ({device.replace(/_/g, " ")})
        </button>
      )}
      <Msg m={msg} />
    </div>
  );
}
