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
import { getGlossaryEntry } from "@/core/training/glossary";
import { HABITS, HABIT_WINDOW_DAYS, getHabit } from "@/core/nutrition/habits";
import { importAppleHealthExport } from "@/integrations/apple-health";
import { WORKOUT_CUES, getCue, missedNote } from "@/core/training/adherence";
import { DESK_BREAK_TIMES, DESK_DAYS } from "@/core/training/desk-breaks";
import {
  EMPTY_HABITS, EMPTY_STATE, deskBreaksFor, ensureWeek, habitView, logDeskBreak, missedInARow, healthHints, healthWeek, importHealth, importPelotonRecords, isOnHold, keepHabit, localDate, logKey,
  planFor, rpeRange, sessionsFor, startHabit, swapHabit, toggleHabitToday, weekStats,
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
    out.set("main", { v: 1, setup: s.setup, safety: s.safety, weeks: s.weeks, habits: s.habits ?? null, calendar: s.calendar ?? {}, introDone: s.introDone ?? false, breakReminders: s.breakReminders ?? false });
    const month = (m: string) => {
      const id = `m-${m}`;
      if (!out.has(id)) out.set(id, { checkins: {}, logs: {}, health: {}, breaks: {} });
      return out.get(id) as { checkins: Record<string, unknown>; logs: Record<string, unknown>; health: Record<string, unknown>; breaks: Record<string, unknown> };
    };
    for (const [d, h] of Object.entries(s.health ?? {})) month(d.slice(0, 7)).health[d] = h;
    for (const [d, c] of Object.entries(s.checkins)) month(d.slice(0, 7)).checkins[d] = c;
    for (const [d, n] of Object.entries(s.breaks ?? {})) month(d.slice(0, 7)).breaks[d] = n;
    for (const [k, l] of Object.entries(s.logs)) month(l.date.slice(0, 7)).logs[k] = l;
    return out;
  }

  function mergeRemote(local: PocketState, docs: { id: string; data(): Record<string, unknown> | undefined }[]): PocketState {
    const s: PocketState = { ...local, weeks: { ...local.weeks }, checkins: { ...local.checkins }, logs: { ...local.logs }, health: { ...local.health }, calendar: { ...local.calendar }, breaks: { ...local.breaks } };
    for (const d of docs) {
      const body = d.data() ?? {};
      if (d.id === "main") {
        if (body.setup) s.setup = body.setup as PocketState["setup"];
        if (body.safety) s.safety = body.safety as PocketState["safety"];
        Object.assign(s.weeks, body.weeks ?? {});
        if (body.habits) s.habits = body.habits as PocketState["habits"];
        Object.assign(s.calendar!, body.calendar ?? {});
        if (body.introDone) s.introDone = true;
        if (body.breakReminders) s.breakReminders = true;
      } else if (d.id.startsWith("m-")) {
        Object.assign(s.checkins, body.checkins ?? {});
        Object.assign(s.logs, body.logs ?? {});
        Object.assign(s.health!, body.health ?? {});
        // A count can only have gone up on another device, so keep the larger one.
        for (const [d, n] of Object.entries((body.breaks ?? {}) as Record<string, number>)) s.breaks![d] = Math.max(s.breaks![d] ?? 0, n);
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
  type View = "today" | "week" | "food" | "progress" | "setup";
  let view = (location.hash.slice(1) || "today") as View;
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
    const hint = healthHints(S, date);
    const energy = [1, 2, 3, 4, 5].map((n) => `<label class="pill"><input type="radio" name="energy" value="${n}"${n === 3 ? " checked" : ""}><span>${["Drained", "Low", "OK", "Good", "Great"][n - 1]}</span></label>`).join("");
    const symptoms = SYMPTOM_CODES.map((c) => `<label class="pill"><input type="checkbox" name="sym" value="${c.id}"><span>${esc(c.label)}</span></label>`).join("");
    return `<section class="card"><h3>Quick check-in</h3><p class="mute">Ten seconds. Your answers adjust today's workout.</p>
      <form id="checkin">
        <label>Hours of sleep <input id="ci-sleep" name="sleep" type="number" inputmode="decimal" step="0.5" min="0" max="14" value="${hint.sleepHours != null ? Math.round(hint.sleepHours * 2) / 2 : 7}"></label>
        ${hint.sleepHours != null ? `<p class="small mute">Filled in from Apple Health.${hint.restingHr != null && hint.restingHrBaseline != null ? ` Resting heart rate ${Math.round(hint.restingHr)} (your usual is about ${Math.round(hint.restingHrBaseline)}) is included too.` : ""}</p>` : ""}
        <fieldset><legend>Energy</legend><div class="pills">${energy}</div></fieldset>
        <label><span>Muscle soreness: <output id="ci-sore-out">2</output> out of 10</span><input id="ci-sore" name="sore" type="range" min="0" max="10" value="2"></label>
        <label class="chk"><input id="ci-pain" name="pain" type="checkbox"> Joint or sharp pain</label>
        <fieldset><legend>Anything like this today?</legend><div class="pills">${symptoms}</div></fieldset>
        <button class="btn">Get today's plan</button>
      </form></section>`;
  }

  // ---------------------------------------------------------------- beginner coaching
  function firstRideCard(): string {
    if (S.introDone) return "";
    const items = [
      ["Set the seat height", "Stand next to the bike and raise the seat to about hip height. On the bike, your knee should still be a little bent when the pedal is at the bottom."],
      ["Set the seat forward or back", "With the pedals level, your front knee should sit roughly above the pedal."],
      ["Handlebars high to start", "Put them level with the seat or a bit higher. It's easier on your back while you get used to riding."],
      ["Shoes", "The Bike+ pedals take cycling shoes with Delta cleats. Clip in toe first, then press down with your heel. To get out, turn your heel outward."],
      ["How to stop", "Press the resistance knob down. That's the brake. Turning it left makes pedaling lighter."],
      ["Have ready", "A water bottle, a small towel and a fan if you have one. Padded bike shorts help; a sore seat for the first two weeks is normal."],
      ["During the class", "Ignore the leaderboard and use less resistance than the instructor says whenever you need to. You should be able to talk the whole ride."],
    ];
    return `<section class="card"><h3>Before your first ride</h3><p class="mute">Ten minutes of setup makes every ride more comfortable.</p>
      <ol class="steps">${items.map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join("")}</ol>
      <button class="btn ghost" data-act="intro-done">Got it, hide this</button></section>`;
  }

  /** One beginner idea a day, in an order that matches the first weeks of training. */
  const LESSONS = ["talk_test", "resistance", "cadence", "rpe", "warm_up", "cool_down", "low_impact_ride", "leaderboard", "rest_day", "doms", "form", "reps_sets_rest", "reps_in_reserve", "consistency_over_intensity", "class_difficulty", "output", "core", "protein", "fiber", "progressive_overload"];
  function learnCard(date: ISODate): string {
    const first = Object.keys(S.weeks).sort()[0] ?? date;
    const n = Math.max(0, Math.round((Date.parse(date) - Date.parse(first)) / 86_400_000));
    const g = getGlossaryEntry(LESSONS[n % LESSONS.length]!);
    if (!g) return "";
    return `<section class="card"><details class="learn"><summary><span class="mute small">Learn one thing today</span><b>${esc(g.term)}</b><span>${esc(g.short)}</span></summary>
      <p>${esc(g.explanation)}</p>${g.whyItMatters ? `<p class="mute">${esc(g.whyItMatters)}</p>` : ""}</details></section>`;
  }

  let breakNote = "";
  function deskBreakCard(date: ISODate): string {
    if (date !== today()) return "";
    const db = deskBreaksFor(S, date);
    if (!db) return "";
    const left = Math.max(0, db.goal - db.done);
    const ideas = db.breaks.map((b) => `<details class="ex"><summary>${esc(b.title)} <span>${b.minutes} min</span></summary><ul>${b.moves.map((m) => `<li>${esc(m.label)}: ${esc(m.dose)}</li>`).join("")}</ul></details>`).join("");
    return `<section class="card"><div class="head"><h3>Desk breaks</h3><span class="mins">${db.done} of ${db.goal}</span></div>
      <p>Your workout is the short part of the day. Get up for two or three minutes about once an hour or two. No change of clothes, no sweat.</p>
      ${ideas}
      <p class="small" role="status">${left ? `${plural(left, "break")} to go today.` : "That's all three. Nice work, and more is fine."}</p>
      <div class="row"><button class="btn" data-act="break-add">I took a break</button>${db.done ? ` <button class="link" data-act="break-undo">Undo</button>` : ""}</div>
      ${S.breakReminders ? "" : `<p class="after"><button class="btn ghost" data-act="break-cal">Remind me on work days</button></p>`}
      ${breakNote ? `<p class="small" role="status">${esc(breakNote)}</p>` : ""}</section>`;
  }

  function habitMini(date: ISODate): string {
    if (date !== today()) return "";
    const hv = habitView(S, date);
    if (!hv) return `<section class="card"><h3>Eat a little better, one habit at a time</h3><p>No diet. Pick one small change and practise it for two weeks.</p><a class="btn ghost" href="#food">Choose a habit</a></section>`;
    return `<section class="card habit"><div class="head"><h3>Today's habit</h3><a href="#food" class="small">Details</a></div>
      <p><b>${esc(hv.habit.title)}.</b> ${esc(hv.habit.action)}</p>
      <button class="btn${hv.doneToday ? "" : " ghost"}" data-act="habit-toggle" aria-pressed="${hv.doneToday}">${hv.doneToday ? "Done today" : "I did it today"}</button></section>`;
  }

  // ---------------------------------------------------------------- food
  function dots(done: string[], startedOn: string): string {
    const days = Array.from({ length: HABIT_WINDOW_DAYS }, (_, i) => addDays(startedOn, i));
    return `<div class="dots" role="img" aria-label="${done.length} days done">${days.map((d) => `<i class="${done.includes(d) ? "on" : d > today() ? "later" : ""}" title="${esc(fmtDay(d, { month: "short", day: "numeric" }))}"></i>`).join("")}</div>`;
  }

  function foodView(): string {
    const h = S.habits ?? EMPTY_HABITS;
    const hv = habitView(S, today());
    const out: string[] = [];
    if (!hv) {
      out.push(`<section class="card"><h3>One small change at a time</h3>
        <p>You don't need a new diet. Pick one easy habit, do it most days for two weeks, and keep it. Then add the next one. Small changes that last beat big ones that don't.</p>
        <p class="mute small">The first one on the list is the easiest place to start.</p></section>`);
      out.push(HABITS.filter((x) => !h.kept.includes(x.key)).map((x) => `<section class="card"><h3>${esc(x.title)}</h3><p>${esc(x.action)}</p><p class="mute">${esc(x.why)}</p><button class="btn ghost" data-act="habit-start" data-key="${x.key}">Start this one</button></section>`).join(""));
    } else {
      const p = hv.progress;
      out.push(`<section class="card habit"><p class="mute small">Your habit for now</p><h3>${esc(hv.habit.title)}</h3><p><b>${esc(hv.habit.action)}</b></p><p>${esc(hv.habit.why)}</p>
        <h4>Easy ways to do it</h4><ul>${hv.habit.ideas.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
        <button class="btn wide${hv.doneToday ? "" : " ghost"}" data-act="habit-toggle" aria-pressed="${hv.doneToday}">${hv.doneToday ? "Done today" : "I did it today"}</button>
        ${dots(h.done, h.startedOn!)}<p class="small">${p.windowDays < HABIT_WINDOW_DAYS ? `Done ${plural(p.doneInWindow, "day")} so far.` : `Done ${p.doneInWindow} of the last ${HABIT_WINDOW_DAYS} days.`} ${esc(p.message)}</p>
        ${p.ready ? `<button class="btn" data-act="habit-keep">Keep it and add the next habit</button>` : ""}
        <details class="short"><summary>Pick a different habit</summary>${HABITS.filter((x) => x.key !== hv.habit.key && !h.kept.includes(x.key)).map((x) => `<div class="logged"><span>${esc(x.title)}</span><button class="link" data-act="habit-swap" data-key="${x.key}">Switch</button></div>`).join("")}</details></section>`);
    }
    if (h.kept.length) out.push(`<section class="card"><h3>Habits you're keeping</h3><ul>${h.kept.map((k) => `<li>${esc(getHabit(k)?.title ?? k)}</li>`).join("")}</ul></section>`);
    const wk = healthWeek(S, today());
    if (wk.kcal) {
      const line = (label: string, v: { avg: number; days: number } | undefined, unit: string) => (v ? `<div><b>${Math.round(v.avg)}</b><span>${esc(label)} (${unit})</span></div>` : "");
      out.push(`<section class="card"><h3>From your food app</h3><p class="mute small">Daily averages over the ${wk.kcal.days} days you logged in the last week, from MyFitnessPal or another app through Apple Health. These are estimates and just for awareness; the habits above matter more than the numbers.</p>
        <div class="figs">${line("calories", wk.kcal, "kcal")}${line("protein", wk.protein, "g")}${line("fiber", wk.fiber, "g")}</div></section>`);
    }
    out.push(`<p class="small mute">None of these ideas use peanuts or tree nuts. Still read every label, since recipes and products change. These habits are for you; the kids just eat the family meal.</p>`);
    return out.join("");
  }

  // ---------------------------------------------------------------- connections
  let calNote = "";
  let importNote = "";
  function connectSection(): string {
    const wk = healthWeek(S, today());
    const days = Object.keys(S.health ?? {}).length;
    const facts = [
      wk.steps && `${Math.round(wk.steps.avg).toLocaleString()} steps a day`,
      wk.sleep && `${wk.sleep.avg.toFixed(1)} hours of sleep`,
      wk.rhr && `resting heart rate ${Math.round(wk.rhr.avg)}`,
      wk.kg && `${(wk.kg.avg * 2.20462).toFixed(1)} lb`,
    ].filter(Boolean);
    return `<section class="card" id="connect"><h3>Connect your data</h3>
      <p>A page like this can't log in to other apps, so you bring your data in as files. Each import adds only what's new.</p>
      <h4>Apple Health</h4>
      <p>This one file brings in what Peloton, MyFitnessPal, your Apple Watch, a smart scale and most fitness apps share with Health: workouts, sleep, resting heart rate, steps, weight and food totals.</p>
      <ol class="steps"><li>On your iPhone, open the Health app and tap your picture at the top right.</li><li>Tap Export All Health Data, then Save to Files.</li><li>Pick that export.zip here. It can take a minute or two.</li></ol>
      <label class="file">Choose Apple Health export<input id="health" type="file" accept=".zip,.xml,application/zip,text/xml"></label>
      <p class="small mute" id="health-status" role="status">${esc(importNote)}${days ? ` ${days} days of Apple Health data on file.` : ""}</p>
      ${facts.length ? `<p class="small">Last 7 days: ${esc(facts.join(", "))}.</p>` : ""}
      <p class="small mute">The file is read on this device. Only daily totals from the last ${120} days and your workouts are kept.</p>
      <h4>Peloton</h4>
      <p>On a computer, open your Peloton profile, go to Workouts and choose <b>Download workouts</b>. Then pick that file here. If Peloton already shares with Apple Health, you can skip this.</p>
      <label class="file">Choose Peloton CSV<input id="csv" type="file" accept=".csv,text/csv"></label>
      <h4>Google Calendar</h4>
      <p>From the Week tab, put your workouts on your calendar with a reminder 15 minutes before. Set your usual time in Setup.</p>
      <h4>MyFitnessPal</h4>
      <p class="small">In MyFitnessPal, open its connected apps (usually More, then Apps &amp; Devices), choose Apple Health and allow it to write nutrition. Menu names change between versions. Once it's on, your daily food totals come in with the Apple Health file. If nothing shows up, check in the Health app that MyFitnessPal is allowed to write data.</p></section>`;
  }

  type Mcp = { callTool(s: string, t: string, i: unknown): Promise<unknown> };
  async function calendarTool(): Promise<Mcp | null> {
    const c = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    try {
      return c?.use ? ((await c.use("mcp")) as Mcp | null) : null;
    } catch {
      return null;
    }
  }
  const NO_CALENDAR = "Calendar reminders work when this page is open in Claude with Google Calendar connected.";
  function calendarError(e: unknown): string {
    const code = (e as { code?: string }).code;
    const msg: Record<string, string> = {
      server_not_connected: "Google Calendar isn't connected. Add it in claude.ai Settings → Connectors, then try again.",
      needs_reauth: "Reconnect Google Calendar in claude.ai Settings → Connectors, then try again.",
      approval_required: "Calendar access needs your OK. Tap the button again and allow it when Claude asks.",
      not_in_manifest: "Google Calendar is turned off for this page. Turn it back on from the page's connector settings in Claude.",
    };
    return msg[code ?? ""] ?? "Couldn't add everything to your calendar. Check it before trying again, so nothing is added twice.";
  }
  const isoLocal = (t: Date) => `${localDate(t)}T${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}:00`;

  /** Three repeating weekday reminders, created once. They don't block time on the calendar. */
  async function addDeskBreakReminders() {
    const mcp = await calendarTool();
    if (!mcp) { breakNote = NO_CALENDAR; render(); return; }
    let first = today();
    while (!DESK_DAYS.includes(new Date(`${first}T12:00:00`).getDay())) first = addDays(first, 1);
    const ideas = deskBreaksFor(S, first)?.breaks.map((b) => `${b.title}: ${b.moves.map((m) => `${m.label}, ${m.dose}`).join("; ")}`).join("\n") ?? "";
    let added = 0;
    for (const time of DESK_BREAK_TIMES) {
      const start = new Date(`${first}T${time}:00`);
      try {
        await mcp.callTool("Google Calendar", "create_event", {
          summary: "Desk break: stand up and move, 3 min",
          startTime: isoLocal(start),
          endTime: isoLocal(new Date(start.getTime() + 3 * 60_000)),
          recurrenceData: ["RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"],
          availability: "AVAILABILITY_FREE",
          description: `Two or three minutes of light movement. Ideas:\n${ideas}`,
          overrideReminders: [{ method: "popup", minutes: 0 }],
        });
        added++;
      } catch (e) {
        breakNote = calendarError(e) + (added ? ` ${plural(added, "reminder")} added before that.` : "");
        update(added ? { ...S, breakReminders: true } : S);
        return;
      }
    }
    breakNote = `Added reminders at ${DESK_BREAK_TIMES.join(", ")} on work days. They repeat and don't block your calendar; move or delete them in Google Calendar.`;
    update({ ...S, breakReminders: true });
  }

  async function addWeekToCalendar() {
    const mcp = await calendarTool();
    if (!mcp) { calNote = NO_CALENDAR; render(); return; }
    const ws = weekStart(sel);
    const time = S.setup?.workoutTime || "18:00";
    const cal = { ...(S.calendar ?? {}) };
    let added = 0;
    for (const d of Array.from({ length: 7 }, (_, i) => addDays(ws, i))) {
      if (d < today()) continue;
      let start = new Date(`${d}T${time}:00`);
      for (const x of sessionsFor(S, d)) {
        if (x.kind === "rest" || x.targetMinutes === 0) continue;
        const key = logKey(d, x.slot);
        const end = new Date(start.getTime() + x.targetMinutes * 60_000);
        if (cal[key]) { start = end; continue; }
        const steps = x.classSearch ? searchGuide(x.classSearch) : "";
        try {
          await mcp.callTool("Google Calendar", "create_event", {
            summary: `${x.title}, ${x.targetMinutes} min`,
            startTime: isoLocal(start),
            endTime: isoLocal(end),
            description: `${getCue(S.setup?.cue) ? `Your plan: ${getCue(S.setup?.cue)!.plan}\n\n` : ""}${x.detail.howHard} ${steps}`.trim(),
            overrideReminders: [{ method: "popup", minutes: 15 }],
          });
          cal[key] = true;
          added++;
        } catch (e) {
          calNote = calendarError(e) + (added ? ` ${plural(added, "workout")} added before that.` : "");
          update({ ...S, calendar: cal });
          return;
        }
        start = end;
      }
    }
    calNote = added ? `Added ${plural(added, "workout")} to Google Calendar, with a reminder 15 minutes before each.` : "This week's workouts are already on your calendar.";
    update({ ...S, calendar: cal });
  }

  // ---------------------------------------------------------------- views
  function hero(): string {
    if (!S.setup) return `<h1>Set up your plan</h1><p class="lede">Pick your days and answer a short safety check. Then this page tells you exactly which Peloton class to take each day.</p>`;
    if (isOnHold(S)) return `<h1>Workouts paused</h1><p class="lede">Your safety check found something a clinician should look at first.</p>`;
    const list = sessionsFor(S, sel).filter((s) => s.kind !== "rest");
    const when = sel === today() ? "Today" : fmtDay(sel, { weekday: "long" });
    if (!list.length) return `<p class="kicker">${esc(when)}</p><h1>Rest day</h1><p class="lede">Recovery is when your body adapts. A relaxed walk is a bonus, not a must.</p>`;
    const main = list[0]!;
    const cue = getCue(S.setup.cue);
    const more = list.slice(1).map((s) => `${s.title.toLowerCase()} (${s.targetMinutes} min)`).join(" and ");
    return `<p class="kicker">${esc(when)}</p><h1><span class="big">${main.targetMinutes}</span> min ${esc(main.title.toLowerCase())}</h1>
      ${meter(main.rpeTarget)}<p class="lede">${esc(main.kind === "ride" ? INTENSITY_GUIDE[main.intensity].talk : main.detail.howHard)}${more ? ` Then ${esc(more)}.` : ""}</p>
      ${cue && sel === today() ? `<p class="plan">Your plan: ${esc(cue.plan)}</p>` : ""}`;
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
    if (sel === today()) {
      const note = missedNote(missedInARow(S, sel));
      if (note && training) out.push(`<section class="card"><h3>${esc(note.title)}</h3><p>${esc(note.text)}</p></section>`);
    }
    if (training && sel === today()) out.push(firstRideCard());
    if (training || S.checkins[sel]) out.push(checkinCard(sel));
    for (const s of sessions) out.push(sessionCard(sel, s));
    out.push(deskBreakCard(sel));
    out.push(habitMini(sel));
    if (sel === today()) out.push(learnCard(sel));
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
      ${weekStart(sel) >= weekStart(today()) ? `<button class="btn ghost wide" data-act="calendar">Add this week to Google Calendar</button>${calNote ? `<p class="small" role="status">${esc(calNote)}</p>` : ""}` : ""}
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
      ${connectSection()}`;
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
        <label>When will you ride? <select id="su-cue" name="cue"><option value="">I'll decide each day</option>${WORKOUT_CUES.map((c) => `<option value="${c.key}"${st.cue === c.key ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
        <p class="small mute">People who decide when and where in advance are much more likely to follow through.</p>
        <label>Usual workout time, for calendar reminders <input id="su-time" name="time" type="time" value="${esc(st.workoutTime ?? "18:00")}"></label>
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
    const body = view === "week" ? weekView() : view === "food" ? (S.setup ? foodView() : setupView()) : view === "progress" ? progressView() : view === "setup" ? setupView() : todayView();
    $("#view").innerHTML = (flash ? `<p class="flash" role="status">${esc(flash)}</p>` : "") + body;
    $("#date").textContent = fmtDay(today());
  }

  // ---------------------------------------------------------------- events
  window.addEventListener("hashchange", () => {
    view = (location.hash.slice(1) || "today") as View;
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
      const hint = healthHints(S, sel);
      const ci = {
        restingHr: hint.restingHr,
        restingHrBaseline: hint.restingHrBaseline,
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
      const setup = { days, restDay: Number(fd.get("rest")), typicalMinutes: Number(fd.get("typical")), busyDayMinutes: Number(fd.get("busy")), startLevel: S.setup?.startLevel ?? Number(fd.get("start") ?? 1), workoutTime: /^\d{2}:\d{2}$/.test(String(fd.get("time"))) ? String(fd.get("time")) : "18:00", cue: getCue(String(fd.get("cue")))?.key, startedOn: S.setup?.startedOn ?? today() };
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
    } else if (act === "intro-done") {
      update({ ...S, introDone: true });
    } else if (act === "habit-toggle") {
      update(toggleHabitToday(S, today()));
    } else if (act === "habit-start") {
      update(startHabit(S, b.dataset.key!, today()), "Started. Tick it off each day you do it.");
    } else if (act === "habit-swap") {
      update(swapHabit(S, b.dataset.key!, today()), "Switched. The old one is there whenever you want it.");
    } else if (act === "habit-keep") {
      update(keepHabit(S, today()), "Kept. Here's your next small habit.");
    } else if (act === "break-add") {
      breakNote = "";
      update(logDeskBreak(S, today(), 1));
    } else if (act === "break-undo") {
      update(logDeskBreak(S, today(), -1));
    } else if (act === "break-cal") {
      breakNote = "Adding reminders…";
      render();
      void addDeskBreakReminders();
    } else if (act === "calendar") {
      calNote = "Adding to your calendar…";
      render();
      void addWeekToCalendar();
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
    if (t.id === "health" && t.files?.[0]) { void importHealthFile(t.files[0]); return; }
    if (t.id === "su-cue") {
      const cue = getCue(t.value);
      const time = document.getElementById("su-time") as HTMLInputElement | null;
      if (cue && time) time.value = cue.defaultTime;
      return;
    }
    if (t.id !== "csv" || !t.files?.[0]) return;
    const text = await t.files[0].text();
    const { records, errors } = parsePelotonCsv(text);
    if (!records.length) { flash = errors[0] ?? "No workouts found in that file."; render(); return; }
    const r = importPelotonRecords(S, records);
    update(r.state, r.added ? `Added ${plural(r.added, "workout")} from Peloton, ${r.matched} matched to your plan.` : "Those workouts were already here.");
  });

  async function importHealthFile(file: File) {
    const status = () => document.getElementById("health-status");
    const mb = (n: number) => (n / 1048576).toFixed(0);
    let read = 0;
    let last = 0;
    async function* chunks(): AsyncGenerator<Uint8Array> {
      const reader = file.stream().getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        read += value.length;
        if (read - last > 4 * 1048576) { last = read; const el = status(); if (el) el.textContent = `Reading ${mb(read)} of ${mb(file.size)} MB…`; }
        yield value;
      }
    }
    try {
      const since = new Date(Date.now() - 120 * 86_400_000);
      const result = await importAppleHealthExport(chunks(), { since });
      const r = importHealth(S, result, today());
      importNote = `Imported ${plural(r.days, "day")} of numbers and ${plural(r.added, "new workout")} (${r.matched} matched to your plan).`;
      update(r.state, importNote);
    } catch (e) {
      importNote = `That file couldn't be read: ${(e as Error).message}. Pick the export.zip the Health app made.`;
      flash = importNote;
      render();
    }
  }

  render();
  void connect();
}
