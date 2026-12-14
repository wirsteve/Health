/**
 * Pocket trainer: a one-file phone page that tells you which Peloton class (or
 * bodyweight routine) to do today. It runs the same deterministic rules as the
 * full app (src/core) in the browser. Built by scripts/build-pocket.mjs.
 *
 * Saved data: the viewer's private db subtree when the page is served as a
 * claude.ai artifact, with a copy in this browser's localStorage.
 */
import { addDays, weekStart, WEEKDAY_NAMES } from "@/core/dates";
import type { ISODate } from "@/core/types";
import { searchGuide } from "@/core/training/classes";
import { getLevel, LEVELS, INTENSITY_GUIDE } from "@/core/training/levels";
import { assessReadiness } from "@/core/training/readiness";
import { routineForSession } from "@/core/training/routines";
import { getExercise } from "@/core/training/exercises";
import type { ClassSearch } from "@/core/training/program";
import { EMPTY_SCREENING, evaluateScreening, type ScreeningAnswers } from "@/core/safety/screening";
import { SYMPTOM_CODES } from "@/core/safety/symptoms";
import { parsePelotonCsv } from "@/integrations/peloton/csv";
import type { RoutineDef } from "@/core/types";
import {
  EMPTY_STATE, ensureWeek, importPelotonRecords, isOnHold, localDate, logKey, planFor, rpeRange, sessionsFor, weekStats,
  type CheckIn, type LogEntry, type PocketState, type TodaySession,
} from "./logic";

{
  // ---------------------------------------------------------------- helpers
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
  const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const today = () => localDate(new Date());
  const fmtDay = (d: ISODate, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(undefined, opts);
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

  // ---------------------------------------------------------------- storage
  const LS_KEY = "pocket-trainer-v1";
  type Db = {
    collection(p: string): { onSnapshot(next: (s: { docs: { id: string; data(): Record<string, unknown> | undefined }[]; metadata: { fromCache: boolean } }) => void, err?: (e: unknown) => void): () => void };
    doc(p: string): { set(d: Record<string, unknown>): Promise<void> };
  };
  let db: Db | null = null;
  let uid: string | null = null;
  let remoteReady = false;
  let storeNote = "Saved in this browser only.";
  const written = new Map<string, string>();

  function readLocal(): PocketState {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) return { ...EMPTY_STATE, ...(JSON.parse(raw) as PocketState) };
    } catch { /* storage blocked: start fresh */ }
    return { ...EMPTY_STATE };
  }
  function writeLocal() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch { /* ignore */ }
  }

  /** Split the state into one main document and one document per month. */
  function docsOf(s: PocketState): Map<string, Record<string, unknown>> {
    const out = new Map<string, Record<string, unknown>>();
    out.set("main", { v: 1, setup: s.setup, safety: s.safety, weeks: s.weeks });
    const month = (m: string) => {
      const id = `m-${m}`;
      if (!out.has(id)) out.set(id, { checkins: {}, logs: {} });
      return out.get(id) as { checkins: Record<string, unknown>; logs: Record<string, unknown> };
    };
    for (const [d, c] of Object.entries(s.checkins)) month(d.slice(0, 7)).checkins[d] = c;
    for (const [k, l] of Object.entries(s.logs)) month(l.date.slice(0, 7)).logs[k] = l;
    return out;
  }

  function mergeRemote(local: PocketState, docs: { id: string; data(): Record<string, unknown> | undefined }[]): PocketState {
    const s: PocketState = { ...local, weeks: { ...local.weeks }, checkins: { ...local.checkins }, logs: { ...local.logs } };
    for (const d of docs) {
      const body = d.data() ?? {};
      if (d.id === "main") {
        if (body.setup) s.setup = body.setup as PocketState["setup"];
        if (body.safety) s.safety = body.safety as PocketState["safety"];
        Object.assign(s.weeks, body.weeks ?? {});
      } else if (d.id.startsWith("m-")) {
        Object.assign(s.checkins, body.checkins ?? {});
        Object.assign(s.logs, body.logs ?? {});
      }
    }
    return s;
  }

  let writing: Promise<void> = Promise.resolve();
  function persist() {
    writeLocal();
    if (!db || !uid || !remoteReady) return;
    const docs = docsOf(S);
    for (const [id, body] of docs) {
      const json = JSON.stringify(body);
      if (written.get(id) === json) continue;
      written.set(id, json);
      const ref = db.doc(`data/users/${uid}/${id}`);
      writing = writing.then(() => ref.set(JSON.parse(json) as Record<string, unknown>)).catch(() => {
        db = null;
        storeNote = "Couldn't save to your Claude account, so this browser keeps the only copy.";
      });
    }
  }

  async function connect() {
    const c = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    if (!c?.use) return;
    const [d, u] = (await Promise.all([c.use("db"), c.use("user")])) as [Db | null, { id(): Promise<string | null> } | null];
    if (!d || !u) return;
    uid = await u.id();
    if (!uid) return;
    db = d;
    storeNote = "Loading your saved plan…";
    const timer = setTimeout(() => { if (!remoteReady) { storeNote = "Can't reach your saved plan yet. Showing this browser's copy."; render(); } }, 10_000);
    const stop = d.collection(`data/users/${uid}`).onSnapshot(
      (snap) => {
        if (snap.metadata.fromCache || remoteReady) return;
        remoteReady = true;
        clearTimeout(timer);
        for (const doc of snap.docs) written.set(doc.id, JSON.stringify(doc.data() ?? {}));
        S = ensureWeek(mergeRemote(S, snap.docs), today());
        storeNote = "Saved privately to your Claude account, so it follows you between devices.";
        persist();
        render();
        setTimeout(() => stop(), 0);
      },
      () => { clearTimeout(timer); db = null; storeNote = "Saved in this browser only."; render(); },
    );
  }

  // ---------------------------------------------------------------- state
  let S: PocketState = ensureWeek(readLocal(), today());
  let view = (location.hash.slice(1) || "today") as "today" | "week" | "progress" | "setup";
  let sel: ISODate = today();
  let flash = "";

  function update(next: PocketState, msg = "") {
    S = ensureWeek(next, today());
    flash = msg;
    persist();
    render();
  }

  // ---------------------------------------------------------------- pieces
  function meter(rpe: string): string {
    const r = rpeRange(rpe);
    if (!r) return "";
    const cells = Array.from({ length: 10 }, (_, i) => {
      const n = i + 1;
      return `<i class="${n >= r[0] && n <= r[1] ? "on" : ""}">${n}</i>`;
    }).join("");
    return `<div class="meter" role="img" aria-label="Effort ${r[0]} to ${r[1]} out of 10"><div class="cells">${cells}</div><div class="ends"><span>Very easy</span><span>All-out</span></div></div>`;
  }

  function guideSteps(cs: ClassSearch): string {
    const text = searchGuide(cs).replace(/^In the Peloton app: /, "");
    const steps = text.split(/ → /);
    const cat = { cycling: "cycling", strength: "strength", stretching: "stretching", yoga: "yoga", walking: "walking", meditation: "meditation", cardio: "cardio" }[cs.discipline];
    return `<ol class="steps">${steps.map((s) => `<li>${esc(s.charAt(0).toUpperCase() + s.slice(1))}</li>`).join("")}</ol>
      <p class="small">On the Bike+ screen use the same filters. On the web: <a href="https://members.onepeloton.com/classes/${cat}" target="_blank" rel="noopener">Peloton ${esc(cat)} classes</a>.</p>`;
  }

  function routineHtml(r: RoutineDef | undefined, label: string): string {
    if (!r) return "";
    const rows = r.blocks.map((b) => {
      const ex = getExercise(b.exerciseKey);
      const dose = b.reps ? `${b.reps} reps` : `${b.seconds} sec`;
      const sets = b.sets > 1 ? `${b.sets} sets of ${dose}` : dose;
      const side = b.perSide ? " each side" : "";
      const rest = b.restSec >= 20 ? `, rest ${b.restSec} sec` : "";
      if (!ex) return "";
      const easier = ex.easier ? getExercise(ex.easier) : undefined;
      return `<details class="ex"><summary><b>${esc(ex.name)}</b><span>${esc(sets + side + rest)}</span></summary>
        <ol>${ex.howTo.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>
        <p class="small">${ex.cues.map(esc).join(" ")}</p>
        ${easier ? `<p class="small">Too hard? Do <b>${esc(easier.name)}</b> instead.</p>` : ""}</details>`;
    }).join("");
    return `<h4>${esc(label)}: ${esc(r.title)} <span class="mute">(about ${r.minutes} min)</span></h4>${rows}`;
  }

  function logForm(date: ISODate, s: TodaySession): string {
    const key = logKey(date, s.slot);
    const l = S.logs[key];
    if (l) {
      const what = l.status === "done" ? `Done: ${l.minutes} min${l.rpe ? `, effort ${l.rpe}/10` : ""}${l.source === "peloton_csv" ? ", from your Peloton history" : ""}` : "Skipped";
      return `<div class="logged"><span>${esc(what)}</span><button class="link" data-act="undo" data-key="${esc(key)}">Undo</button></div>`;
    }
    const opts = Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}"${i + 1 === (rpeRange(s.rpeTarget)?.[1] ?? 4) ? " selected" : ""}>${i + 1}</option>`).join("");
    return `<form class="log" data-key="${esc(key)}" data-slot="${s.slot}">
      <label>Minutes <input id="m-${esc(key)}" name="minutes" type="number" inputmode="numeric" min="1" max="240" value="${s.targetMinutes}"></label>
      <label>How hard, 1–10 <select id="r-${esc(key)}" name="rpe">${opts}</select></label>
      <label class="chk"><input id="p-${esc(key)}" name="pain" type="checkbox"> Something hurt</label>
      <div class="row"><button class="btn" name="done" value="done">Mark done</button><button class="btn ghost" name="done" value="skipped">Skipped it</button></div>
    </form>`;
  }

  function sessionCard(date: ISODate, s: TodaySession): string {
    if (s.kind === "rest") {
      return `<section class="card"><h3>${esc(s.title)}</h3>${s.adjustmentNote ? `<p class="note">${esc(s.adjustmentNote)}</p>` : ""}
        <p>${esc(s.detail.main.join(" "))}</p><p class="mute">${esc(s.detail.pelotonTips)}</p></section>`;
    }
    const r = routineForSession({ kind: s.kind, minutes: s.targetMinutes, routineKind: s.detail.routineKind === "cooldown" || s.detail.routineKind === "warmup" ? undefined : s.detail.routineKind, routineLevel: s.detail.routineLevel, routineVariant: s.detail.routineVariant });
    const bits = [
      s.adjustmentNote ? `<p class="note">${esc(s.adjustmentNote)}</p>` : "",
      s.detail.combinedWith ? `<p class="mute">${esc(s.detail.combinedWith)}</p>` : "",
      `<p><b>How hard:</b> ${esc(s.detail.howHard.replace(/([^.])$/, "$1."))} ${esc(s.detail.talkTest)}</p>`,
      `<p class="mute">${esc(s.detail.pelotonTips)}</p>`,
      s.classSearch ? `<h4>Find the class</h4>${guideSteps(s.classSearch)}` : "",
      s.kind === "ride" ? `<h4>Before and after</h4><ul>${[...s.detail.warmup, ...s.detail.main.slice(1), ...s.detail.cooldown].map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "",
      s.kind !== "ride" && r.main ? `<p class="small">Or skip the class and follow this routine:</p>` : "",
      routineHtml(r.warmup && s.kind !== "ride" ? r.warmup : undefined, "Warm-up"),
      routineHtml(r.main, s.kind === "strength" ? "Routine" : "Stretches"),
      routineHtml(r.cooldown, "Cool-down"),
      s.detail.shortOptions.length ? `<details class="short"><summary>Short on time?</summary>${s.detail.shortOptions.map((o) => `<p><b>${esc(o.title)}.</b> ${esc(o.description)}</p>${o.classSearch ? guideSteps(o.classSearch) : ""}`).join("")}</details>` : "",
    ];
    return `<section class="card"><div class="head"><h3>${esc(s.title)}</h3><span class="mins">${s.targetMinutes} min</span></div>${bits.join("")}${logForm(date, s)}</section>`;
  }

  function checkinCard(date: ISODate): string {
    const ci = S.checkins[date];
    if (ci) {
      const r = assessReadiness(ci);
      const cls = r.status === "green" ? "ok" : r.status === "yellow" ? "caution" : "alert";
      const emergency = ci.symptoms?.some((c) => SYMPTOM_CODES.find((x) => x.id === c)?.severity === "emergency");
      return `<section class="card ${cls}"><h3>${r.status === "green" ? "Good to go" : r.status === "yellow" ? "Take it easier today" : r.status === "red" ? "Recovery day" : "No workout today"}</h3>
        <p>${esc(r.message)}</p>${r.safetyMessage ? `<p><b>${esc(r.safetyMessage)}</b></p>` : ""}
        ${emergency ? `<p><b>If this is happening now, call 911 (or your local emergency number).</b></p>` : ""}
        ${r.reasons.length ? `<p class="small">Based on: ${esc(r.reasons.join(", "))}.</p>` : ""}
        <button class="link" data-act="recheck">Redo check-in</button></section>`;
    }
    const energy = [1, 2, 3, 4, 5].map((n) => `<label class="pill"><input type="radio" name="energy" value="${n}"${n === 3 ? " checked" : ""}><span>${["Drained", "Low", "OK", "Good", "Great"][n - 1]}</span></label>`).join("");
    const symptoms = SYMPTOM_CODES.map((c) => `<label class="pill"><input type="checkbox" name="sym" value="${c.id}"><span>${esc(c.label)}</span></label>`).join("");
    return `<section class="card"><h3>Quick check-in</h3><p class="mute">Ten seconds. Your answers adjust today's workout.</p>
      <form id="checkin">
        <label>Hours of sleep <input id="ci-sleep" name="sleep" type="number" inputmode="decimal" step="0.5" min="0" max="14" value="7"></label>
        <fieldset><legend>Energy</legend><div class="pills">${energy}</div></fieldset>
        <label><span>Muscle soreness: <output id="ci-sore-out">2</output> out of 10</span><input id="ci-sore" name="sore" type="range" min="0" max="10" value="2"></label>
        <label class="chk"><input id="ci-pain" name="pain" type="checkbox"> Joint or sharp pain</label>
        <fieldset><legend>Anything like this today?</legend><div class="pills">${symptoms}</div></fieldset>
        <button class="btn">Get today's plan</button>
      </form></section>`;
  }

  // ---------------------------------------------------------------- views
  function hero(): string {
    if (!S.setup) return `<h1>Set up your plan</h1><p class="lede">Pick your days and answer a short safety check. Then this page tells you exactly which Peloton class to take each day.</p>`;
    if (isOnHold(S)) return `<h1>Workouts paused</h1><p class="lede">Your safety check found something a clinician should look at first.</p>`;
    const list = sessionsFor(S, sel).filter((s) => s.kind !== "rest");
    const when = sel === today() ? "Today" : fmtDay(sel, { weekday: "long" });
    if (!list.length) return `<p class="kicker">${esc(when)}</p><h1>Rest day</h1><p class="lede">Recovery is when your body adapts. A relaxed walk is a bonus, not a must.</p>`;
    const main = list[0]!;
    const more = list.slice(1).map((s) => `${s.title.toLowerCase()} (${s.targetMinutes} min)`).join(" and ");
    return `<p class="kicker">${esc(when)}</p><h1><span class="big">${main.targetMinutes}</span> min ${esc(main.title.toLowerCase())}</h1>
      ${meter(main.rpeTarget)}<p class="lede">${esc(main.kind === "ride" ? INTENSITY_GUIDE[main.intensity].talk : main.detail.howHard)}${more ? ` Then ${esc(more)}.` : ""}</p>`;
  }

  function todayView(): string {
    if (!S.setup) return setupView();
    const out: string[] = [];
    if (sel !== today()) out.push(`<p><button class="link" data-act="back">Back to today</button></p>`);
    if (isOnHold(S) && S.safety) {
      out.push(`<section class="card alert"><h3>See a clinician before starting</h3>${S.safety.reasons.map((r) => `<p>${esc(r)}</p>`).join("")}
        <p>This page won't suggest workouts until you confirm a clinician has cleared you.</p>
        <button class="btn" data-act="cleared">A clinician has cleared me to exercise</button></section>`);
      return out.join("");
    }
    const sessions = sessionsFor(S, sel);
    const training = sessions.some((s) => s.kind !== "rest");
    if (training || S.checkins[sel]) out.push(checkinCard(sel));
    for (const s of sessions) out.push(sessionCard(sel, s));
    const extras = Object.entries(S.logs).filter(([, l]) => l.date === sel && l.slot === null);
    if (extras.length) out.push(`<section class="card"><h3>Also done</h3>${extras.map(([k, l]) => `<div class="logged"><span>${esc(l.title)}: ${l.minutes} min</span><button class="link" data-act="undo" data-key="${esc(k)}">Remove</button></div>`).join("")}</section>`);
    const rec = S.weeks[weekStart(sel)];
    if (rec?.note && sel === today()) out.push(`<section class="card"><h3>Coach's note: ${esc(rec.note.title.toLowerCase())}</h3>${rec.note.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</section>`);
    return out.join("");
  }

  function weekView(): string {
    if (!S.setup) return setupView();
    const ws = weekStart(sel);
    const plan = planFor(S, ws)!;
    const st = weekStats(S, ws);
    const level = getLevel(plan.level);
    const pct = st.plannedMinutes ? Math.min(100, Math.round((st.completedMinutes / st.plannedMinutes) * 100)) : 0;
    const rows = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => {
      const ss = sessionsFor(S, d);
      const items = ss.map((s) => {
        const l = S.logs[logKey(d, s.slot)];
        const tag = s.kind === "rest" ? "" : l ? (l.status === "done" ? `<em class="done">Done</em>` : `<em class="skip">Skipped</em>`) : "";
        return `<span>${esc(s.title)}${s.targetMinutes ? ` <span class="mute">${s.targetMinutes} min</span>` : ""} ${tag}</span>`;
      }).join("");
      return `<button class="day${d === today() ? " now" : ""}" data-act="pick" data-date="${d}"><b>${esc(fmtDay(d, { weekday: "short" }))}<small>${esc(fmtDay(d, { day: "numeric" }))}</small></b><div>${items}</div></button>`;
    }).join("");
    return `<section class="card"><div class="head"><h3>Week of ${esc(fmtDay(ws, { month: "long", day: "numeric" }))}</h3><span class="mins">Level ${plan.level}</span></div>
      <p class="mute">${esc(level.focus)}</p>
      <div class="bar" role="img" aria-label="${st.completedMinutes} of ${st.plannedMinutes} minutes done"><i style="width:${pct}%"></i></div>
      <p class="small">${st.completedMinutes} of ${st.plannedMinutes} planned minutes done${S.weeks[ws]?.deload ? ". This is a lighter week on purpose." : ""}</p>
      ${plan.notes.map((n) => `<p class="small">${esc(n)}</p>`).join("")}</section>
      <div class="days">${rows}</div>
      <p class="row"><button class="link" data-act="prevweek">Previous week</button><button class="link" data-act="nextweek">Next week</button></p>
      <p class="small mute">Tap a day to see its workout or log one you did.</p>`;
  }

  function progressView(): string {
    if (!S.setup) return setupView();
    const cur = S.weeks[weekStart(today())]?.level ?? S.setup.startLevel;
    const ladder = LEVELS.map((l) => `<li class="${l.level === cur ? "now" : l.level < cur ? "past" : ""}"><b>${l.level}</b><div><span>${esc(l.phaseName)}</span><small>${esc(l.nominalWeeks)}: ${esc(l.focus)}</small></div></li>`).join("");
    const weeks = Object.keys(S.weeks).sort().slice(-8);
    const stats = weeks.map((w) => weekStats(S, w));
    const max = Math.max(30, ...stats.map((s) => Math.max(s.plannedMinutes, s.completedMinutes)));
    const bars = stats.map((s) => `<div class="wk"><span>${esc(fmtDay(s.weekStart, { month: "short", day: "numeric" }))}</span><div class="track"><i class="plan" style="width:${(s.plannedMinutes / max) * 100}%"></i><i class="done" style="width:${(s.completedMinutes / max) * 100}%"></i></div><b>${s.completedMinutes}</b></div>`).join("");
    const done = Object.values(S.logs).filter((l) => l.status === "done");
    const total = done.reduce((a, l) => a + l.minutes, 0);
    const notes = Object.entries(S.weeks).filter(([, w]) => w.note).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 4);
    return `<section class="card"><div class="figs"><div><b>${done.length}</b><span>workouts done</span></div><div><b>${total}</b><span>minutes moved</span></div><div><b>${cur}</b><span>level of 10</span></div></div></section>
      <section class="card"><h3>Minutes each week</h3><p class="small"><i class="key done"></i> done <i class="key plan"></i> planned</p>${bars || `<p class="mute">Your weeks show up here.</p>`}</section>
      <section class="card"><h3>Your year, level by level</h3><p class="mute">You move up when two or three weeks in a row felt manageable and nothing hurt. The calendar is only a rough guide.</p><ol class="ladder">${ladder}</ol></section>
      ${notes.length ? `<section class="card"><h3>Coach's notes</h3>${notes.map(([w, r]) => `<p><b>Week of ${esc(fmtDay(w, { month: "short", day: "numeric" }))}: ${esc(r.note!.title)}.</b> ${esc(r.note!.lines.join(" "))}</p>`).join("")}</section>` : ""}
      <section class="card"><h3>Bring in your Peloton history</h3>
        <p>On a computer, open your Peloton profile, go to Workouts and choose <b>Download workouts</b>. Then pick that file here. Rides you did fill in the matching day of your plan.</p>
        <label class="file">Choose Peloton CSV<input id="csv" type="file" accept=".csv,text/csv"></label>
        <p class="small mute">The file is read on this device. Only the date, type, minutes and class title of each workout are kept.</p></section>`;
  }

  const SAFETY_QS: [keyof ScreeningAnswers, string][] = [
    ["chestPainWithExertion", "Chest pain or pressure when you're active"],
    ["shortnessOfBreathAtRestOrMild", "Short of breath at rest or with light effort"],
    ["dizzinessOrFainting", "Dizziness or fainting"],
    ["palpitations", "A racing or irregular heartbeat"],
    ["ankleSwelling", "Swollen ankles"],
    ["calfPainWhenWalking", "Calf pain when walking"],
    ["knownHeartMurmur", "A heart murmur you've been told about"],
    ["unusualFatigue", "Unusual tiredness with everyday activities"],
    ["knownHeartDisease", "Diagnosed heart disease"],
    ["knownDiabetes", "Diagnosed diabetes"],
    ["knownKidneyDisease", "Diagnosed kidney disease"],
    ["highBloodPressure", "High blood pressure"],
    ["heartRateAffectingMedication", "A medicine that changes your heart rate (such as a beta blocker)"],
    ["recentSurgeryOrInjury", "Surgery or an injury in the last few months"],
    ["doctorSaidOnlySupervisedExercise", "A clinician said to exercise only with supervision"],
  ];
  const JOINTS = ["knee", "hip", "low_back", "shoulder", "neck", "ankle", "wrist"];

  function setupView(): string {
    const st = S.setup ?? { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1 };
    const dayOrder = [1, 2, 3, 4, 5, 6, 0];
    const days = dayOrder.map((d) => `<label class="pill"><input type="checkbox" name="days" value="${d}"${st.days.includes(d) ? " checked" : ""}><span>${WEEKDAY_NAMES[d]!.slice(0, 3)}</span></label>`).join("");
    const rest = dayOrder.map((d) => `<option value="${d}"${st.restDay === d ? " selected" : ""}>${WEEKDAY_NAMES[d]}</option>`).join("");
    const sel = (name: string, vals: number[], cur: number) => `<select id="su-${name}" name="${name}">${vals.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${v} minutes</option>`).join("")}</select>`;
    const qs = SAFETY_QS.map(([k, label]) => `<label class="chk"><input type="checkbox" name="q" value="${k}"> ${esc(label)}</label>`).join("");
    const joints = JOINTS.map((j) => `<label class="pill"><input type="checkbox" name="joint" value="${j}"><span>${j.replace("_", " ")}</span></label>`).join("");
    const prior = S.safety ? `<p class="small">Last safety check: ${esc(S.safety.reasons[0] ?? "")} Answer again below to update it.</p>` : "";
    return `<form id="setup">
      <section class="card"><h3>Your week</h3>
        <fieldset><legend>Days you can work out</legend><div class="pills">${days}</div></fieldset>
        <label>Rest day <select id="su-rest" name="rest">${rest}</select></label>
        <label>Time on a normal day ${sel("typical", [15, 20, 30, 45, 60], st.typicalMinutes)}</label>
        <label>Time on a busy day ${sel("busy", [10, 15, 20], st.busyDayMinutes)}</label>
        ${S.setup ? "" : `<fieldset><legend>Where are you starting?</legend>
          <label class="chk"><input type="radio" name="start" value="1" checked> New to exercise, or it's been a while</label>
          <label class="chk"><input type="radio" name="start" value="3"> I already ride 2–3 times a week</label></fieldset>`}
      </section>
      <section class="card"><h3>Safety check</h3>
        <p class="mute">Tick anything that applies. Only the result is saved, not your answers. This is a screening, not a diagnosis.</p>${prior}
        <label class="chk"><input type="checkbox" name="active"> I've exercised at least 3 days a week for the last 3 months</label>
        ${qs}
        <label class="chk"><input type="checkbox" name="bpok"> My blood pressure is under control (if you ticked high blood pressure)</label>
        <fieldset><legend>Joints that give you trouble</legend><div class="pills">${joints}</div></fieldset>
      </section>
      <button class="btn wide">${S.setup ? "Save changes" : "Build my plan"}</button>
    </form>
    ${S.setup ? `<section class="card"><h3>Your data</h3><p>${esc(storeNote)}</p>
      <button class="link danger" data-act="reset">Start over and erase everything</button><div id="reset-confirm"></div></section>` : ""}`;
  }

  function render() {
    $("#hero").innerHTML = hero();
    document.querySelectorAll("nav a").forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === `#${view}` ? "page" : "false"));
    const body = view === "week" ? weekView() : view === "progress" ? progressView() : view === "setup" ? setupView() : todayView();
    $("#view").innerHTML = (flash ? `<p class="flash" role="status">${esc(flash)}</p>` : "") + body;
    $("#date").textContent = fmtDay(today());
  }

  // ---------------------------------------------------------------- events
  window.addEventListener("hashchange", () => {
    view = (location.hash.slice(1) || "today") as typeof view;
    flash = "";
    render();
    window.scrollTo(0, 0);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") { const t = today(); if (!S.weeks[weekStart(t)]) update(S); else render(); }
  });

  document.addEventListener("input", (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === "ci-sore") $("#ci-sore-out").textContent = t.value;
  });

  document.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement;
    const fd = new FormData(f);
    const submitter = (e as SubmitEvent).submitter as HTMLButtonElement | null;
    if (f.id === "checkin") {
      const ci = {
        sleepHours: Number(fd.get("sleep")) || null,
        energy: Number(fd.get("energy")) || null,
        soreness: Number(fd.get("sore")),
        pain: fd.get("pain") === "on",
        symptoms: fd.getAll("sym").map(String),
      };
      const r = assessReadiness(ci);
      update({ ...S, checkins: { ...S.checkins, [sel]: { ...ci, status: r.status } satisfies CheckIn } });
    } else if (f.classList.contains("log")) {
      const key = f.dataset.key!;
      const slot = Number(f.dataset.slot);
      const s = sessionsFor(S, sel).find((x) => x.slot === slot);
      if (!s) return;
      const status = submitter?.value === "skipped" ? "skipped" : "done";
      const entry: LogEntry = {
        date: sel, slot, kind: s.kind, title: s.title, status,
        minutes: status === "done" ? Math.max(1, Math.min(240, Number(fd.get("minutes")) || s.targetMinutes)) : 0,
        rpe: status === "done" ? Number(fd.get("rpe")) : null,
        pain: fd.get("pain") === "on", source: "manual",
      };
      update({ ...S, logs: { ...S.logs, [key]: entry } }, status === "done" ? "Nice work. Logged." : "Logged as skipped. No need to make it up.");
    } else if (f.id === "setup") {
      const days = fd.getAll("days").map(Number);
      if (days.length < 2) { flash = "Pick at least two days."; render(); return; }
      const qs = new Set(fd.getAll("q").map(String));
      const answers: ScreeningAnswers = { ...EMPTY_SCREENING, currentlyActive: fd.get("active") === "on", jointProblems: fd.getAll("joint").map(String), highBloodPressureControlled: fd.get("bpok") === "on" };
      for (const [k] of SAFETY_QS) (answers as unknown as Record<string, boolean>)[k] = qs.has(k);
      answers.bloodPressureMedication = false;
      const res = evaluateScreening(answers);
      const setup = { days, restDay: Number(fd.get("rest")), typicalMinutes: Number(fd.get("typical")), busyDayMinutes: Number(fd.get("busy")), startLevel: S.setup?.startLevel ?? Number(fd.get("start") ?? 1) };
      const first = !S.setup;
      update({ ...S, setup, safety: { level: res.level, reasons: res.reasons, constraints: res.constraints, cleared: false } }, first ? "Your plan is ready." : "Saved.");
      if (first || res.level === "stop_and_see_clinician") location.hash = "today";
    }
  });

  document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (!b) return;
    const act = b.dataset.act;
    if (act === "undo") {
      const logs = { ...S.logs };
      delete logs[b.dataset.key!];
      update({ ...S, logs });
    } else if (act === "recheck") {
      const checkins = { ...S.checkins };
      delete checkins[sel];
      update({ ...S, checkins });
    } else if (act === "cleared" && S.safety) {
      update({ ...S, safety: { ...S.safety, cleared: true } }, "Thanks. Your plan starts gently.");
    } else if (act === "pick") {
      sel = b.dataset.date!;
      flash = "";
      location.hash = "today";
      render();
    } else if (act === "back") {
      sel = today();
      render();
    } else if (act === "prevweek" || act === "nextweek") {
      sel = addDays(weekStart(sel), act === "prevweek" ? -7 : 7);
      render();
    } else if (act === "reset") {
      $("#reset-confirm").innerHTML = `<p>This erases your plan, check-ins and logs on every device.</p><button class="btn danger" data-act="reset-yes">Erase everything</button> <button class="link" data-act="reset-no">Keep my data</button>`;
    } else if (act === "reset-no") {
      $("#reset-confirm").innerHTML = "";
    } else if (act === "reset-yes") {
      const keep = new Set(docsOf(S).keys());
      S = { ...EMPTY_STATE };
      if (db && uid && remoteReady) for (const id of keep) { const ref = db.doc(`data/users/${uid}/${id}`); written.set(id, "{}"); writing = writing.then(() => ref.set({})).catch(() => undefined); }
      try { localStorage.removeItem(LS_KEY); } catch { /* ignore */ }
      sel = today();
      location.hash = "setup";
      render();
    }
  });

  document.addEventListener("change", async (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id !== "csv" || !t.files?.[0]) return;
    const text = await t.files[0].text();
    const { records, errors } = parsePelotonCsv(text);
    if (!records.length) { flash = errors[0] ?? "No workouts found in that file."; render(); return; }
    const r = importPelotonRecords(S, records);
    update(r.state, r.added ? `Added ${plural(r.added, "workout")} from Peloton, ${r.matched} matched to your plan.` : "Those workouts were already here.");
  });

  render();
  void connect();
}
