/**
 * Pocket trainer: a one-file phone page that tells you which Peloton class (or
 * bodyweight routine) to do today. It runs the same deterministic rules as the
 * full app (src/core) in the browser. Built by scripts/build-pocket.mjs.
 *
 * Saved data: the viewer's private db subtree when the page is served as a
 * claude.ai artifact, with a copy in this browser's localStorage. Installed
 * from the web (scripts/build-pocket.mjs --app) it keeps everything on the
 * phone, offers backups, and writes calendar files instead of using a connector.
 */
import { addDays, weekStart, WEEKDAY_NAMES } from "@/core/dates";
import type { ISODate } from "@/core/types";
import { searchGuide } from "@/core/training/classes";
import { getLevel, LEVELS, INTENSITY_GUIDE } from "@/core/training/levels";
import { assessReadiness } from "@/core/training/readiness";
import { routineForSession } from "@/core/training/routines";
import { getExercise } from "@/core/training/exercises";
import type { ClassSearch } from "@/core/training/program";
import { EMPTY_SCREENING, evaluateScreening } from "@/core/safety/screening";
import { SYMPTOM_CODES } from "@/core/safety/symptoms";
import { parsePelotonCsv } from "@/integrations/peloton/csv";
import type { RoutineDef } from "@/core/types";
import { getGlossaryEntry } from "@/core/training/glossary";
import { HABITS, HABIT_WINDOW_DAYS, getHabit } from "@/core/nutrition/habits";
import { importAppleHealthExport } from "@/integrations/apple-health";
import { parseHealthText } from "@/integrations/apple-health-flat";
import { WORKOUT_CUES, getCue, missedNote } from "@/core/training/adherence";
import { DESK_BREAK_TIMES, DESK_DAYS } from "@/core/training/desk-breaks";
import { DUMBBELL_SIZES_LB, KETTLEBELL_SIZES_LB } from "@/core/training/equipment";
import { PRINCIPLES } from "@/core/training/principles";
import { EVIDENCE } from "@/core/evidence";
import { ALL_EXTRAS, PELOTON_EXTRAS, type PelotonExtra } from "@/core/training/variety";
import { trainerWorkout, videoSearchUrl, type TrainerMove } from "@/core/training/trainer";
import { FAMILY_ACTIVITIES, getFamilyActivity } from "@/core/training/family";
import { pelotonFavourites, type PelotonFavourites } from "@/core/training/peloton-history";
import { feltBlock, stepsFrom, withFeel, type Feel } from "@/core/training/move-feel";
import { demoSvg } from "@/lib/move-demo";
import { getDemo } from "@/lib/demos";
import { toIcs, type CalEvent } from "./ics";
import { addPerson, labelOf, parsePeople, removePerson, renamePerson, storageKey, DEFAULT_PEOPLE, MAIN_ID, MAX_PEOPLE, type People } from "./people";
import type { ShortOption } from "@/core/training/program";
import {
  EMPTY_HABITS, EMPTY_STATE, levelOn, deskBreaksFor, ensureWeek, habitView, logDeskBreak, missedInARow, healthHints, healthWeek, importHealth, importPelotonRecords, isOnHold, keepHabit, localDate, logKey,
  planFor, rpeRange, sessionsFor, startHabit, swapHabit, toggleHabitToday, weekStats, weekEvents, backupOf, parseBackup, liftScreeningHold, dayStatus, pastClasses, repairState, feelHistory, setFeel, backupDue,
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

  // ---------------------------------------------------------------- mode
  /** True inside claude.ai, where storage and Google Calendar come from Claude. False in the installed app. */
  const IN_CLAUDE = typeof (window as unknown as { claude?: { use?: unknown } }).claude?.use === "function";
  const INSTALLED = matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  // ---------------------------------------------------------------- storage
  const LS_KEY = "pocket-trainer-v1";
  const HINT_KEY = "pocket-install-hint-hidden";
  const PEOPLE_KEY = "pocket-people";
  /** Who is using the app. In claude.ai each person has their own account, so there is only one. */
  let people: People = DEFAULT_PEOPLE;
  if (!IN_CLAUDE) try { people = parsePeople(localStorage.getItem(PEOPLE_KEY)); } catch { /* storage blocked */ }
  const savePeople = () => { try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(people)); } catch { /* ignore */ } };
  const keyOf = (id: string) => storageKey(LS_KEY, id);
  type Db = {
    collection(p: string): { onSnapshot(next: (s: { docs: { id: string; data(): Record<string, unknown> | undefined }[]; metadata: { fromCache: boolean } }) => void, err?: (e: unknown) => void): () => void };
    doc(p: string): { set(d: Record<string, unknown>): Promise<void> };
  };
  let db: Db | null = null;
  let uid: string | null = null;
  let remoteReady = false;
  const PHONE_NOTE = "Saved on this phone only. Download a backup now and then, so a new phone can pick up where you left off.";
  let storeNote = IN_CLAUDE ? "Saved in this browser only." : PHONE_NOTE;
  const written = new Map<string, string>();

  /** Set when this phone refused the last save (storage full, or blocked as in private browsing). */
  let saveFailed = false;
  function readLocal(id = people.active): PocketState {
    let raw: string | null = null;
    try { raw = localStorage.getItem(keyOf(id)); } catch { /* storage blocked: start fresh */ }
    if (!raw) return { ...EMPTY_STATE };
    try {
      // Anything malformed is dropped piece by piece instead of losing the whole plan.
      return repairState(JSON.parse(raw));
    } catch {
      // Unreadable: keep the damaged copy aside so a fresh start can't overwrite it.
      try { localStorage.setItem(`${keyOf(id)}-damaged`, raw); } catch { /* ignore */ }
      return { ...EMPTY_STATE };
    }
  }
  function writeLocal() {
    try {
      localStorage.setItem(keyOf(people.active), JSON.stringify(S));
      saveFailed = false;
    } catch {
      saveFailed = true;
    }
  }

  /** Split the state into one main document and one document per month. */
  function docsOf(s: PocketState): Map<string, Record<string, unknown>> {
    const out = new Map<string, Record<string, unknown>>();
    out.set("main", { v: 1, setup: s.setup, safety: s.safety, weeks: s.weeks, habits: s.habits ?? null, calendar: s.calendar ?? {}, introDone: s.introDone ?? false, breakReminders: s.breakReminders ?? false });
    const month = (m: string) => {
      const id = `m-${m}`;
      if (!out.has(id)) out.set(id, { checkins: {}, logs: {}, health: {}, breaks: {}, feel: {} });
      return out.get(id) as { checkins: Record<string, unknown>; logs: Record<string, unknown>; health: Record<string, unknown>; breaks: Record<string, unknown>; feel: Record<string, unknown> };
    };
    for (const [d, h] of Object.entries(s.health ?? {})) month(d.slice(0, 7)).health[d] = h;
    for (const [d, c] of Object.entries(s.checkins)) month(d.slice(0, 7)).checkins[d] = c;
    for (const [d, n] of Object.entries(s.breaks ?? {})) month(d.slice(0, 7)).breaks[d] = n;
    for (const [k, l] of Object.entries(s.logs)) month(l.date.slice(0, 7)).logs[k] = l;
    for (const [k, f] of Object.entries(s.feel ?? {})) month(k.slice(0, 7)).feel[k] = f;
    return out;
  }

  function mergeRemote(local: PocketState, docs: { id: string; data(): Record<string, unknown> | undefined }[]): PocketState {
    const s: PocketState = { ...local, weeks: { ...local.weeks }, checkins: { ...local.checkins }, logs: { ...local.logs }, health: { ...local.health }, calendar: { ...local.calendar }, breaks: { ...local.breaks }, feel: { ...local.feel } };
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
        Object.assign(s.feel!, body.feel ?? {});
        // A count can only have gone up on another device, so keep the larger one.
        for (const [d, n] of Object.entries((body.breaks ?? {}) as Record<string, number>)) s.breaks![d] = Math.max(s.breaks![d] ?? 0, n);
      }
    }
    // Whatever came back from the account is checked like a local save.
    return repairState(s);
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
        S = ensureWeek(liftScreeningHold(mergeRemote(S, snap.docs)), today());
        storeNote = "Saved privately to your Claude account, so it follows you between devices.";
        persist();
        render();
        setTimeout(() => stop(), 0);
      },
      () => { clearTimeout(timer); db = null; storeNote = "Saved in this browser only."; render(); },
    );
  }

  // ---------------------------------------------------------------- state
  let S: PocketState = ensureWeek(liftScreeningHold(readLocal()), today());
  type View = "today" | "week" | "food" | "you" | "progress" | "setup";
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
    const cells = Array.from({ length: 10 }, (_, i) => `<i class="${i + 1 >= r[0] && i + 1 <= r[1] ? "on" : ""}">${i + 1}</i>`).join("");
    return `<div class="meter" role="img" aria-label="Effort ${r[0]} to ${r[1]} out of 10"><div class="cells">${cells}</div><div class="ends"><span>Very easy</span><span>All-out</span></div></div>`;
  }

  /** "Light resistance (about 30–40)…" → "30–40". */
  function resistanceOf(s: TodaySession): string | null {
    if (s.kind !== "ride") return null;
    const m = /about (\d+)[–-](\d+)/.exec(INTENSITY_GUIDE[s.intensity].peloton);
    return m ? `${m[1]}–${m[2]}` : null;
  }

  /** Peloton disciplines in plain words. */
  const DISCIPLINE_WORD: Record<string, string> = { cycling: "ride", strength: "strength", stretching: "stretching", yoga: "yoga", walking: "walking", running: "running", meditation: "meditation", cardio: "cardio", bootcamp: "bootcamp", bike_bootcamp: "bike bootcamp", outdoor: "outdoor" };
  let favMemo: { s: PocketState; f: PelotonFavourites } | null = null;
  /** Favourite instructors and class types from the imported Peloton file. */
  function favs(): PelotonFavourites {
    if (favMemo?.s !== S) favMemo = { s: S, f: pelotonFavourites(pastClasses(S), today()) };
    return favMemo.f;
  }
  let learnedMemo: { s: PocketState; date: ISODate; keys: Set<string> } | null = null;
  /** Moves in workouts done before this date (last 120 days): anything else is new and opens its how-to. */
  function learned(date: ISODate): Set<string> {
    if (learnedMemo?.s === S && learnedMemo.date === date) return learnedMemo.keys;
    const keys = new Set<string>();
    const from = addDays(date, -120);
    for (const l of Object.values(S.logs)) {
      if (l.status !== "done" || l.slot === null || l.date >= date || l.date < from) continue;
      const s = sessionsFor(S, l.date).find((x) => x.slot === l.slot);
      if (!s) continue;
      const r = routinesOf(l.date, s);
      for (const part of [r.warmup, r.main, r.cooldown]) for (const b of part?.blocks ?? []) keys.add(b.exerciseKey);
    }
    learnedMemo = { s: S, date, keys };
    return keys;
  }
  /** The move's drawing, or nothing if it has none. */
  const demoOf = (key: string, name: string) => {
    const d = getDemo(key);
    return d ? demoSvg(d, name) : "";
  };
  const names = (xs: { name: string; count: number }[]) => xs.map((x) => `<b>${esc(x.name)}</b> (${x.count})`).join(xs.length === 2 ? " and " : ", ");

  function guideSteps(cs: ClassSearch): string {
    const text = searchGuide(cs).replace(/^In the Peloton app: /, "");
    const steps = text.split(/ → /);
    const cat = { cycling: "cycling", strength: "strength", stretching: "stretching", yoga: "yoga", walking: "walking", meditation: "meditation", cardio: "cardio" }[cs.discipline];
    const who = favs().instructors[cs.discipline];
    const fav = who?.length ? `<p class="small fav">From your Peloton history: you've taken the most ${esc(DISCIPLINE_WORD[cs.discipline] ?? cs.discipline)} classes with ${names(who)}. Add the Instructor filter to find one of theirs that fits.</p>` : "";
    return `<ol class="steps">${steps.map((s) => `<li>${esc(s.charAt(0).toUpperCase() + s.slice(1))}</li>`).join("")}</ol>${fav}
      <p class="small mute">Same filters on the bike's screen, or on the web: <a href="https://members.onepeloton.com/classes/${cat}" target="_blank" rel="noopener">Peloton ${esc(cat)} classes</a>.</p>`;
  }

  function routineHtml(r: RoutineDef | undefined, label: string, known: Set<string> = new Set()): string {
    if (!r) return "";
    const rows = r.blocks.map((b) => {
      const ex = getExercise(b.exerciseKey);
      if (!ex) return "";
      const dose = b.reps ? `${b.reps} reps` : `${b.seconds} sec`;
      const sets = (b.sets > 1 ? `${b.sets} × ${dose}` : dose) + (b.perSide ? " each side" : "");
      const name = `${esc(ex.name)}${b.load ? `<small class="load">${esc(b.load.charAt(0).toUpperCase() + b.load.slice(1))}</small>` : ""}`;
      const easier = ex.easier ? getExercise(ex.easier) : undefined;
      const isNew = !known.has(b.exerciseKey);
      return `<details class="ex"${isNew ? " open" : ""}><summary><span>${name}${isNew ? ` <i class="new">New</i>` : ""}</span><small>${esc(sets)}</small></summary>
        ${demoOf(b.exerciseKey, ex.name)}
        <ol>${ex.howTo.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>
        <p class="small">${ex.cues.map(esc).join(" ")}</p>
        ${easier ? `<p class="small">Too hard? Do <b>${esc(easier.name)}</b> instead.</p>` : ""}</details>`;
    }).join("");
    return `<h4>${esc(label)} <span class="mute">${esc(r.title)}, about ${r.minutes} min</span></h4><div class="exlist">${rows}</div>`;
  }

  /** One row of the day. Opens in place; at most one is open at a time. */
  function item(id: string, o: { title: string; meta: string; state: "todo" | "done" | "skip" | "info" | "warn"; body: string; quick?: string }): string {
    return `<div class="item s-${o.state}"><details id="${esc(id)}" name="day"><summary><span class="mark" aria-hidden="true"></span><span class="t"><b>${esc(o.title)}</b><small>${o.meta}</small></span></summary><div class="body">${o.body}</div></details>${o.quick ?? ""}</div>`;
  }

  function logForm(date: ISODate, s: TodaySession): string {
    const key = logKey(date, s.slot);
    const l = S.logs[key];
    if (l) {
      const what = l.status === "done" ? `Done, ${l.minutes} min${l.rpe ? `, effort ${l.rpe} of 10` : ""}${l.source === "peloton_csv" ? ", from your Peloton history" : l.source === "apple_health" ? ", from Apple Health" : ""}` : "Skipped. No need to make it up.";
      return `<div class="logged"><span>${esc(what)}</span><button class="link" data-act="undo" data-key="${esc(key)}">Undo</button></div>`;
    }
    const top = rpeRange(s.rpeTarget)?.[1] ?? 4;
    const opts = Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}"${i + 1 === top ? " selected" : ""}>${i + 1}</option>`).join("");
    return `<form class="log" data-key="${esc(key)}" data-slot="${s.slot}">
      <div class="pair"><label>Minutes <input id="m-${esc(key)}" name="minutes" type="number" inputmode="numeric" min="1" max="240" value="${s.targetMinutes}"></label>
      <label>How hard, 1–10 <select id="r-${esc(key)}" name="rpe">${opts}</select></label></div>
      <label class="chk"><input id="p-${esc(key)}" name="pain" type="checkbox"> Something hurt</label>
      <div class="row"><button class="btn" name="done" value="done">Done</button><button class="btn ghost" name="done" value="skipped">Skipped it</button></div>
    </form>`;
  }

  /** The routine the plan picked for a session, with the user's dumbbells and sore joints applied. */
  function routinesOf(date: ISODate, s: TodaySession) {
    const r = routineForSession({ kind: s.kind, minutes: s.targetMinutes, routineKind: s.detail.routineKind === "cooldown" || s.detail.routineKind === "warmup" ? undefined : s.detail.routineKind, routineLevel: s.detail.routineLevel, routineVariant: s.detail.routineVariant, equipment: S.setup?.dumbbellsLb?.length || S.setup?.kettlebellLb ? { dumbbellsLb: S.setup.dumbbellsLb ?? [], kettlebellLb: S.setup.kettlebellLb ?? null } : null, planLevel: levelOn(S, date), limitations: S.safety?.constraints.limitations });
    if (!r.main) return { ...r, feelNotes: {} as Record<string, string> };
    // How earlier sessions felt sets today's reps (answers from today itself wait for next time).
    const f = withFeel(r.main, feelHistory(S, date), S.safety?.constraints.limitations);
    return { ...r, main: f.routine, feelNotes: f.notes };
  }
  /** Strength and stretching days are led by the trainer; rides by a Peloton class. */
  const coachLed = (s: TodaySession) => s.kind === "strength" || s.kind === "mobility";

  /** Sets ticked off during a workout, kept until the page reloads. */
  const ticked = new Set<string>();
  const FEEL_LABEL: Record<Feel, string> = { easy: "Too easy", right: "About right", hard: "Too hard" };
  const FEEL_NEXT: Record<Feel, string> = {
    easy: "Got it. Say too easy again next time and you get more.",
    right: "Got it. Same again next time.",
    hard: "Got it. Next time is a bit easier.",
  };
  /** What this answer does next time, worked out with the same rule the plan uses. */
  function feelNext(id: string, exerciseKey: string, f: Feel): string {
    if (f !== "easy") return FEEL_NEXT[f];
    const before = feelHistory(S, id.slice(0, 10))(exerciseKey);
    return stepsFrom([...before, f]) > stepsFrom(before) ? "Got it. Twice in a row, so next time you get a bit more." : FEEL_NEXT.easy;
  }
  /** "How did it feel?" for one move: the answer sets the next session's dose. */
  function feelHtml(id: string, m: TrainerMove): string {
    const cur = S.feel?.[id]?.[m.exerciseKey];
    const btns = (Object.keys(FEEL_LABEL) as Feel[]).map((f) => `<button type="button" data-act="feel" data-key="${esc(id)}" data-ex="${esc(m.exerciseKey)}" data-v="${f}" aria-pressed="${cur === f}">${FEEL_LABEL[f]}</button>`).join("");
    return `<div class="feel"><span class="small">How did it feel?</span><div class="feel-btns" role="group" aria-label="How did ${esc(m.name)} feel?">${btns}</div>${cur ? `<p class="small mute" role="status">${esc(feelNext(id, m.exerciseKey, cur))}</p>` : ""}</div>`;
  }
  function moveHtml(id: string, m: TrainerMove, isNew: boolean, note = "", rate = false): string {
    const ex = getExercise(m.exerciseKey);
    const sets = Array.from({ length: m.sets }, (_, i) => {
      const k = `${id}|${m.exerciseKey}|${i}`;
      return `<label class="set"><input type="checkbox" data-set="${esc(k)}" data-rest="${m.restSec}"${ticked.has(k) ? " checked" : ""}><span>Set ${i + 1}</span></label>`;
    }).join("");
    return `<li class="move"><div class="mv"><b>${esc(m.name)}${isNew ? ` <i class="new">New move</i>` : ""}</b><span class="dose">${esc(m.dose)}</span></div>
      ${m.load ? `<p class="load small">${esc(m.load.charAt(0).toUpperCase() + m.load.slice(1))}</p>` : ""}
      ${note ? `<p class="felt small">${esc(note)}</p>` : ""}
      <div class="sets" role="group" aria-label="Sets of ${esc(m.name)}">${sets}</div>
      ${rate ? feelHtml(id, m) : ""}
      <details class="ex how"${isNew ? " open" : ""}><summary><span>${isNew ? "Here's how" : "Show me how"}</span></summary>
        ${demoOf(m.exerciseKey, m.name)}
        ${ex ? `<ol>${ex.howTo.map((h) => `<li>${esc(h)}</li>`).join("")}</ol><p class="small">${ex.cues.map(esc).join(" ")}</p>` : ""}
        ${m.easier ? `<p class="small">Too hard? Do <b>${esc(m.easier)}</b> instead.</p>` : ""}
        <p class="small"><a href="${esc(videoSearchUrl(m.name))}" target="_blank" rel="noopener">Find a video of this move</a> <span class="mute">(a YouTube search, so check the video is from a qualified trainer)</span></p></details></li>`;
  }
  function coachHtml(date: ISODate, s: TodaySession): string {
    const r = routinesOf(date, s);
    if (!r.main) return "";
    const w = trainerWorkout(r.main, { light: s.adjusted });
    const id = `${date}#${s.slot}`;
    const known = learned(date);
    return `<div class="coach"><p class="coach-intro">${esc(w.intro)}</p>
      ${r.warmup ? `<details class="sub"><summary>Warm up first, about ${r.warmup.minutes} min</summary>${routineHtml(r.warmup, "Warm-up", known)}</details>` : ""}
      <ol class="moves">${w.moves.map((m) => moveHtml(id, m, !known.has(m.exerciseKey), r.feelNotes[m.exerciseKey], date <= today())).join("")}</ol>
      <p class="rest-timer" role="status" aria-live="polite" id="rest-${esc(id)}"></p>
      ${r.cooldown ? `<details class="sub"><summary>Cool down after, about ${r.cooldown.minutes} min</summary>${routineHtml(r.cooldown, "Cool-down", known)}</details>` : ""}</div>`;
  }

  function sessionBody(date: ISODate, s: TodaySession): string {
    const r = routinesOf(date, s);
    const led = coachLed(s) && !!r.main;
    const more = [
      s.kind === "ride" ? `<details class="sub"><summary>Before and after</summary><ul>${[...s.detail.warmup, ...s.detail.main.slice(1), ...s.detail.cooldown].map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : "",
      led && s.classSearch ? `<details class="sub"><summary>Rather follow a Peloton class?</summary><p class="small mute">Same effort and length, with an instructor on screen.</p>${guideSteps(s.classSearch)}</details>` : "",
      s.kind === "ride" && r.cooldown ? `<details class="sub"><summary>Cool-down stretches</summary>${routineHtml(r.cooldown, "Cool-down", learned(date))}</details>` : "",
      s.detail.swaps?.length ? `<details class="sub"><summary>Not feeling the bike? Swap it</summary><p class="small mute">Same effort, different class. Log it on this row when you're done; the minutes count the same.</p>${options(s.detail.swaps)}</details>` : "",
      s.detail.addOns?.length ? `<details class="sub"><summary>${esc(s.detail.addOns.length === 1 ? s.detail.addOns[0]!.title : "Optional extras")}</summary>${options(s.detail.addOns, s.detail.addOns.length === 1)}</details>` : "",
      s.detail.shortOptions.length ? `<details class="sub"><summary>Short on time?</summary>${s.detail.shortOptions.map((o) => `<p><b>${esc(o.title)}.</b> ${esc(o.description)}</p>${o.classSearch ? guideSteps(o.classSearch) : ""}`).join("")}</details>` : "",
    ].join("");
    return `${s.adjustmentNote ? `<p class="note">${esc(s.adjustmentNote)}</p>` : ""}
      ${led ? coachHtml(date, s) : `<p>${esc(s.detail.howHard.replace(/([^.])$/, "$1."))} ${esc(s.detail.talkTest)}</p>`}
      ${!led && s.classSearch ? `<h4>Find the class</h4>${guideSteps(s.classSearch)}` : ""}
      ${s.detail.weightGuide ? `<h4>Which weights to grab</h4><ul class="small">${s.detail.weightGuide.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
      ${led ? "" : `<p class="small mute">${esc(s.detail.pelotonTips)}</p>`}
      ${s.kind === "strength" || s.kind === "mobility" ? `<p class="small">Kids around? This works on the living-room floor. Let them copy the moves or count your reps.</p>` : ""}
      ${more}${logForm(date, s)}`;
  }

  /** Class options (swaps, add-ons, rest-day extras), each with its search steps. */
  function options(list: ShortOption[], untitled = false): string {
    return list.map((o) => `${untitled ? "" : `<h4>${esc(o.title)}</h4>`}<p>${esc(o.description)}</p>${o.classSearch ? guideSteps(o.classSearch) : ""}`).join("");
  }

  function sessionItem(date: ISODate, s: TodaySession): string {
    const l = S.logs[logKey(date, s.slot)];
    const state = l ? (l.status === "done" ? "done" : "skip") : "todo";
    const meta = `${s.targetMinutes} min${l ? (l.status === "done" ? ", done" : ", skipped") : ""}${s.adjusted ? ", adjusted today" : ""}`;
    return item(`s-${date}-${s.slot}`, { title: s.title, meta, state, body: sessionBody(date, s) });
  }

  function checkinItem(date: ISODate): string {
    const ci = S.checkins[date];
    if (ci) {
      const r = assessReadiness(ci);
      const emergency = ci.symptoms?.some((c) => SYMPTOM_CODES.find((x) => x.id === c)?.severity === "emergency");
      const verdict = r.status === "green" ? "Good to go" : r.status === "yellow" ? "Take it easier today" : r.status === "red" ? "Recovery day" : "No workout today";
      return item(`ci-${date}`, {
        title: "Check-in", meta: esc(verdict), state: r.status === "green" ? "done" : "warn",
        body: `<p>${esc(r.message)}</p>${r.safetyMessage ? `<p class="alert"><b>${esc(r.safetyMessage)}</b></p>` : ""}
          ${emergency ? `<p class="alert"><b>If this is happening now, call 911 (or your local emergency number).</b></p>` : ""}
          ${r.reasons.length ? `<p class="small mute">Based on: ${esc(r.reasons.join(", "))}.</p>` : ""}
          <button class="link" data-act="recheck">Redo check-in</button>`,
      });
    }
    const hint = healthHints(S, date);
    const energy = ["Drained", "Low", "OK", "Good", "Great"].map((w, i) => `<label class="seg"><input type="radio" name="energy" value="${i + 1}"${i === 2 ? " checked" : ""}><span>${w}</span></label>`).join("");
    const symptoms = SYMPTOM_CODES.map((c) => `<label class="chk"><input type="checkbox" name="sym" value="${c.id}"> ${esc(c.label)}</label>`).join("");
    return item(`ci-${date}`, {
      title: "Check in first", meta: "Ten seconds. It adjusts today's workout.", state: "todo",
      body: `<form id="checkin">
        <fieldset><legend>Energy</legend><div class="segs">${energy}</div></fieldset>
        <div class="pair"><label>Hours of sleep <input id="ci-sleep" name="sleep" type="number" inputmode="decimal" step="0.5" min="0" max="14" value="${hint.sleepHours != null ? Math.round(hint.sleepHours * 2) / 2 : 7}"></label>
        <label><span>Soreness <output id="ci-sore-out">2</output> of 10</span><input id="ci-sore" name="sore" type="range" min="0" max="10" value="2"></label></div>
        ${hint.sleepHours != null ? `<p class="small mute">Sleep filled in from Apple Health.${hint.restingHr != null && hint.restingHrBaseline != null ? ` Resting heart rate ${Math.round(hint.restingHr)} (usually about ${Math.round(hint.restingHrBaseline)}) is included.` : ""}</p>` : ""}
        <label class="chk"><input id="ci-pain" name="pain" type="checkbox"> Joint or sharp pain</label>
        <fieldset class="warn"><legend>Any warning signs today, like chest pain, dizziness or a racing heart?</legend>
          <div class="segs two"><label class="seg"><input type="radio" name="warn" value="no" required><span>No</span></label><label class="seg"><input type="radio" name="warn" value="yes"><span>Yes</span></label></div>
          <div class="symlist">${symptoms}</div></fieldset>
        <button class="btn wide">Get today's plan</button>
      </form>`,
    });
  }

  // ---------------------------------------------------------------- beginner coaching
  const BIKE_SETUP = [
    ["Seat height", "Stand next to the bike and raise the seat to about hip height. On the bike, your knee should still be a little bent when the pedal is at the bottom."],
    ["Seat forward or back", "With the pedals level, your front knee should sit roughly above the pedal."],
    ["Handlebars high", "Level with the seat or a bit higher while you get used to riding. It's easier on your back."],
    ["Shoes", "The Bike+ pedals take cycling shoes with Delta cleats. Clip in toe first, then press down with your heel. To get out, turn your heel outward."],
    ["How to stop", "Press the resistance knob down. That's the brake. Turning it left makes pedaling lighter."],
    ["Have ready", "Water, a small towel and a fan if you have one. A sore seat for the first two weeks is normal; padded shorts help."],
    ["During the class", "Ignore the leaderboard. Use less resistance than the instructor says whenever you need to. You should be able to talk the whole ride."],
  ];
  function bikeItem(): string {
    if (S.introDone) return "";
    return item("bike", {
      title: "Set up the bike", meta: "Before your first ride, about 10 minutes", state: "info",
      body: `<ol class="steps">${BIKE_SETUP.map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join("")}</ol>
        <button class="btn ghost" data-act="intro-done">Done, hide this</button>`,
    });
  }

  /** One beginner idea a day, in an order that matches the first weeks of training. */
  const LESSONS = ["talk_test", "resistance", "cadence", "rpe", "warm_up", "cool_down", "low_impact_ride", "leaderboard", "rest_day", "doms", "form", "reps_sets_rest", "reps_in_reserve", "consistency_over_intensity", "class_difficulty", "output", "core", "protein", "fiber", "progressive_overload"];
  function learnItem(date: ISODate): string {
    const first = S.setup?.startedOn ?? Object.keys(S.weeks).sort()[0] ?? date;
    const n = Math.max(0, Math.round((Date.parse(date) - Date.parse(first)) / 86_400_000));
    const g = getGlossaryEntry(LESSONS[n % LESSONS.length]!);
    if (!g) return "";
    return item("learn", { title: g.term, meta: `One idea for today. ${esc(g.short)}`, state: "info", body: `<p>${esc(g.explanation)}</p>${g.whyItMatters ? `<p class="mute">${esc(g.whyItMatters)}</p>` : ""}` });
  }

  let breakNote = "";
  let breakHtml = "";
  function deskBreakItem(date: ISODate): string {
    if (date !== today()) return "";
    const db = deskBreaksFor(S, date);
    if (!db) return "";
    const pips = Array.from({ length: db.goal }, (_, i) => `<i class="${i < db.done ? "on" : ""}"></i>`).join("");
    const ideas = db.breaks.map((b) => `<details class="ex"><summary><span>${esc(b.title)}</span><small>${b.minutes} min</small></summary><ul>${b.moves.map((m) => `<li>${esc(m.label)}: ${esc(m.dose)}</li>`).join("")}</ul></details>`).join("");
    return item("breaks", {
      title: "Desk breaks", meta: `<span class="pips" role="img" aria-label="${db.done} of ${db.goal} done">${pips}</span> ${db.done >= db.goal ? "All done. More is fine." : `${db.done} of ${db.goal} today`}`,
      state: db.done >= db.goal ? "done" : "todo",
      body: `<p>Get up for two or three minutes every hour or two. No change of clothes, no sweat.</p><div class="exlist">${ideas}</div>
        ${db.done ? `<p><button class="link" data-act="break-undo">Take one off</button></p>` : ""}
        ${S.breakReminders ? "" : `<button class="btn ghost" data-act="break-cal">Remind me on work days</button>`}
        ${breakNote ? `<p class="small" role="status">${esc(breakNote)}</p>` : breakHtml ? `<p class="small" role="status">${breakHtml}</p>` : ""}`,
      quick: `<button class="quick" data-act="break-add" aria-label="I took a break">+1</button>`,
    });
  }

  function habitItem(date: ISODate): string {
    if (date !== today()) return "";
    const hv = habitView(S, date);
    if (!hv) return item("habit", { title: "Pick a food habit", meta: "One small change, not a diet", state: "info", body: `<p>Practise one easy habit for two weeks, keep it, then add the next.</p><a class="btn ghost" href="#food">Choose a habit</a>` });
    return item("habit", {
      title: hv.habit.title, meta: hv.doneToday ? "Food habit, done today" : "Today's food habit", state: hv.doneToday ? "done" : "todo",
      body: `<p>${esc(hv.habit.action)}</p><ul>${hv.habit.ideas.map((i) => `<li>${esc(i)}</li>`).join("")}</ul><a href="#food">See your two weeks</a>`,
      quick: `<button class="quick${hv.doneToday ? " on" : ""}" data-act="habit-toggle" aria-pressed="${hv.doneToday}" aria-label="${hv.doneToday ? "Done today" : "I did it today"}">${hv.doneToday ? "Done" : "Did it"}</button>`,
    });
  }

  /** Moving with the kids: logged as an extra, so it never changes the plan. */
  function familyItem(date: ISODate): string {
    const logged = Object.values(S.logs).filter((l) => l.date === date && l.slot === null && l.source === "manual" && l.ext?.startsWith("family:"));
    const opts = FAMILY_ACTIVITIES.map((a, i) => `<label class="seg"><input type="radio" name="fam" value="${a.key}"${i === 0 ? " checked" : ""}><span>${esc(a.title)}</span></label>`).join("");
    const how = FAMILY_ACTIVITIES.map((a) => `<li><b>${esc(a.title)}.</b> ${esc(a.how)}</li>`).join("");
    return item(`fam-${date}`, {
      title: "Moving with the kids", meta: logged.length ? `${logged.reduce((n, l) => n + l.minutes, 0)} min today, a bonus` : "A bonus, never homework", state: logged.length ? "done" : "info",
      body: `<p>Walks, bike rides and the playground count as activity. Log them here. They show under "Also done" and never change your plan.</p>
        <details class="sub"><summary>Make it count a bit more</summary><ul class="small">${how}</ul></details>
        <form id="family" data-date="${date}"><fieldset><legend>What did you do?</legend><div class="segs">${opts}</div></fieldset>
        <label>Minutes <input id="fam-min" name="minutes" type="number" inputmode="numeric" min="1" max="240" value="20"></label>
        <button class="btn ghost wide">Log it</button></form>`,
    });
  }

  // ---------------------------------------------------------------- food
  function dots(done: string[], startedOn: string): string {
    const days = Array.from({ length: HABIT_WINDOW_DAYS }, (_, i) => addDays(startedOn, i));
    return `<div class="dots" role="img" aria-label="${done.length} days done">${days.map((d) => `<i class="${done.includes(d) ? "on" : d > today() ? "later" : ""}${d === today() ? " now" : ""}" title="${esc(fmtDay(d, { month: "short", day: "numeric" }))}"></i>`).join("")}</div>`;
  }

  function foodView(): string {
    const h = S.habits ?? EMPTY_HABITS;
    const hv = habitView(S, today());
    const out: string[] = [];
    if (!hv) {
      out.push(`<h1>One small change at a time</h1>
        <p class="lede">No diet. Pick one easy habit, do it most days for two weeks, and keep it. Then add the next. The first one is the easiest place to start.</p>
        <div class="list">${HABITS.filter((x) => !h.kept.includes(x.key)).map((x) => `<div class="pick"><div><b>${esc(x.title)}</b><p>${esc(x.action)}</p><p class="small mute">${esc(x.why)}</p></div><button class="btn ghost" data-act="habit-start" data-key="${x.key}">Start</button></div>`).join("")}</div>`);
    } else {
      const p = hv.progress;
      out.push(`<p class="kicker">Your habit for now</p><h1>${esc(hv.habit.title)}</h1><p class="lede">${esc(hv.habit.action)}</p>
        <section class="habitbox">
          ${dots(h.done, h.startedOn!)}
          <p class="count"><b>${p.doneInWindow}</b> ${p.doneInWindow === 1 ? "day" : "days"} done${p.windowDays < HABIT_WINDOW_DAYS ? " so far" : ` of the last ${HABIT_WINDOW_DAYS}`}</p>
          <p class="small">${esc(p.message)}</p>
          <button class="btn wide${hv.doneToday ? " ghost" : ""}" data-act="habit-toggle" aria-pressed="${hv.doneToday}">${hv.doneToday ? "Done today. Undo" : "I did it today"}</button>
          ${p.ready ? `<button class="btn wide" data-act="habit-keep">Keep it and add the next habit</button>` : ""}
        </section>
        <section class="card"><h3>Why it helps</h3><p>${esc(hv.habit.why)}</p><h3>Easy ways to do it</h3><ul>${hv.habit.ideas.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></section>
        <section class="card"><details class="sub"><summary>Pick a different habit</summary>${HABITS.filter((x) => x.key !== hv.habit.key && !h.kept.includes(x.key)).map((x) => `<div class="logged"><span>${esc(x.title)}</span><button class="link" data-act="habit-swap" data-key="${x.key}">Switch</button></div>`).join("")}</details></section>`);
    }
    if (h.kept.length) out.push(`<section class="card"><h3>Habits you're keeping</h3><ul>${h.kept.map((k) => `<li>${esc(getHabit(k)?.title ?? k)}</li>`).join("")}</ul></section>`);
    const wk = healthWeek(S, today());
    if (wk.kcal) {
      const fig = (label: string, v: { avg: number; days: number } | undefined) => (v ? `<div><b>${Math.round(v.avg).toLocaleString()}</b><span>${esc(label)}</span></div>` : "");
      out.push(`<section class="card"><h3>From your food app</h3><div class="figs">${fig("calories", wk.kcal)}${fig("protein, g", wk.protein)}${fig("fiber, g", wk.fiber)}</div>
        <p class="small mute">Estimated daily averages over the ${plural(wk.kcal.days, "day")} you logged this week, from MyFitnessPal or another app through Apple Health. Just for awareness; the habit matters more than the numbers.</p></section>`);
    }
    out.push(`<p class="small mute">None of these ideas use peanuts or tree nuts. Still read every label, since recipes and products change. These habits are for you; the kids just eat the family meal.</p>`);
    return out.join("");
  }

  // ---------------------------------------------------------------- connections
  let calNote = "";
  /** Status with a link in it (built from escaped parts), for the installed app's calendar file. */
  let calHtml = "";
  let importNote = "";
  let pasteNote = "";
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
      <h4>Peloton</h4>
      <p>Your Peloton file is the richest feed: every class you've taken, with its instructor, so the coach can point you to the instructors you already like.</p>
      <ol class="steps"><li>On a computer, sign in to Peloton on the web and open your profile.</li><li>Go to Workouts and choose <b>Download workouts</b>.</li><li>Send the file to your phone (AirDrop or email works) and pick it here.</li></ol>
      <label class="file">Choose Peloton CSV<input id="csv" type="file" accept=".csv,text/csv"></label>
      <p class="small mute">Do it again every few weeks; each import adds only new classes. Peloton has no way for a page like this to sync on its own.</p>
      <h4>Apple Health</h4>
      <p>Turn on Apple Health in the Peloton app's settings on your iPhone and your classes land in Health too, with heart rate if you wear an Apple Watch. This one file brings in what Peloton, MyFitnessPal, your Apple Watch, a smart scale and most fitness apps share with Health: workouts, sleep, resting heart rate, steps, weight and food totals.</p>
      <ol class="steps"><li>On your iPhone, open the Health app and tap your picture at the top right.</li><li>Tap Export All Health Data, then Save to Files.</li><li>Pick that export.zip here. It can take a minute or two.</li></ol>
      <label class="file">Choose Apple Health export<input id="health" type="file" accept=".zip,.xml,application/zip,text/xml"></label>
      <h4>Today's numbers, without the big file</h4>
      <p>A free iPhone Shortcut can copy today's steps, weight, sleep, resting heart rate and food totals. Run it, come back here and tap the button.</p>
      <button class="btn ghost wide" data-act="health-paste">Paste from Apple Health</button>
      <p class="small" id="paste-status" role="status">${esc(pasteNote)}</p>
      <details class="sub"><summary>Paste it yourself</summary>
        <textarea id="health-text" rows="4" aria-label="Apple Health numbers" placeholder='{"steps": 8412, "weight": "201.4 lb"}'></textarea>
        <button class="btn ghost" data-act="health-text">Bring these in</button></details>
      <details class="sub"><summary>Build the shortcut (about five minutes, once)</summary>
        <ol class="steps">
          <li>Open the Shortcuts app, tap +, and name it "Copy for coach".</li>
          <li>Add <b>Find Health Samples</b>: Type is Steps, Start Date is Today. Then <b>Calculate Statistics</b>, Sum.</li>
          <li>Add <b>Find Health Samples</b>: Type is Weight, Start Date is Today, Sort by Start Date, Latest First, Limit 1. ("Today" matters: on a day you skip the scale, no old weight is copied.)</li>
          <li>Again: Type is Resting Heart Rate, Start Date is Today, Latest First, Limit 1.</li>
          <li>For sleep: Type is Sleep Analysis, Start Date is in the last 1 day, Value is not In Bed, Value is not Awake. Add <b>Get Details of Health Sample</b>, Duration, then <b>Calculate Statistics</b>, Sum.</li>
          <li>If you log food in MyFitnessPal or another app that writes to Health: <b>Find Health Samples</b>, Type Dietary Energy, Start Date is Today, then <b>Calculate Statistics</b>, Sum. The same for Protein.</li>
          <li>Add <b>Dictionary</b> with text items <code>steps</code>, <code>weight</code>, <code>resting_hr</code> and <code>sleep</code>, plus <code>calories</code> and <code>protein</code> if you did the food step, each filled with the matching result (tap the value, then Select Variable).</li>
          <li>Add <b>Copy to Clipboard</b>. Run it once and allow access to Health.</li>
          <li>Add it to your Home Screen from the shortcut's menu. Each evening: tap it, open this app, tap Paste from Apple Health.</li>
        </ol></details>
      <p class="small mute" id="health-status" role="status">${esc(importNote)}${days ? ` ${plural(days, "day")} of Apple Health data on file.` : ""}</p>
      ${facts.length ? `<p class="small">Last 7 days: ${esc(facts.join(", "))}.</p>` : ""}
      <p class="small mute">The file is read on this device. Only daily totals from the last ${120} days and your workouts are kept.</p>
      <h4>${IN_CLAUDE ? "Google Calendar" : "Calendar reminders"}</h4>
      <p>From the Week tab, put your workouts on your ${IN_CLAUDE ? "" : "phone's "}calendar with a reminder 15 minutes before. Set your usual time in Setup.</p>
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
  /** Hand a file to the phone: the share sheet where it can take files, else a download. Must run inside a tap. */
  function saveFile(name: string, type: string, text: string): string {
    const file = new File([text], name, { type });
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    // On iPhone a calendar file opens straight into "Add all"; elsewhere it downloads.
    if (!(IS_IOS && type === "text/calendar")) a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    return url;
  }
  const fileLink = (url: string, label: string) => (url ? ` <a href="${url}" target="_blank" rel="noopener">${esc(label)}</a>` : "");

  /** The installed app has no calendar connector: write a calendar file the phone adds in one tap. */
  function calendarFileForWeek() {
    const now = isoLocal(new Date()).slice(0, 16);
    const events: CalEvent[] = weekEvents(S, weekStart(sel), today()).filter((e) => e.start > now).map((e) => ({ uid: `${e.key}@ride-coach`, start: e.start, minutes: e.minutes, summary: e.title, description: e.description, alarmMinutes: 15 }));
    if (!events.length) { calNote = "Nothing left to add this week."; render(); return; }
    const url = saveFile(`workouts-${weekStart(sel)}.ics`, "text/calendar", toIcs(events, new Date()));
    calHtml = `${esc(`${plural(events.length, "workout")} in the calendar file, each with a reminder 15 minutes before. Tap Add All when your calendar asks. If the week changes, add it again.`)}${fileLink(url, "Open the file again")}`;
    calNote = "";
    render();
  }
  function calendarFileForBreaks() {
    let first = today();
    while (!DESK_DAYS.includes(new Date(`${first}T12:00:00`).getDay())) first = addDays(first, 1);
    const ideas = deskBreaksFor(S, first)?.breaks.map((b) => `${b.title}: ${b.moves.map((m) => `${m.label}, ${m.dose}`).join("; ")}`).join("\n") ?? "";
    const events: CalEvent[] = DESK_BREAK_TIMES.map((t) => ({ uid: `desk-break-${t.replace(":", "")}@ride-coach`, start: `${first}T${t}`, minutes: 3, summary: "Desk break: stand up and move, 3 min", description: `Two or three minutes of light movement. Ideas:\n${ideas}`, alarmMinutes: 0, rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", free: true }));
    const url = saveFile("desk-breaks.ics", "text/calendar", toIcs(events, new Date()));
    breakHtml = `${esc(`Reminders at ${DESK_BREAK_TIMES.join(", ")} on work days. Tap Add All when your calendar asks. They repeat and don't block your calendar.`)}${fileLink(url, "Open the file again")}`;
    breakNote = "";
    update({ ...S, breakReminders: true });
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
  /** The bike-console readout at the top of Today: what to do, at a glance. */
  function consoleHtml(): string {
    if (isOnHold(S)) return `<section class="console hold"><p class="when">Workouts paused</p><h1>See a clinician first</h1><p class="talk">Your safety check found something a clinician should look at before you start.</p></section>`;
    const list = sessionsFor(S, sel).filter((s) => s.kind !== "rest");
    const when = sel === today() ? "Today" : fmtDay(sel, { weekday: "long", month: "short", day: "numeric" });
    if (!list.length) {
      const rest = sessionsFor(S, sel)[0];
      return `<section class="console"><p class="when">${esc(when)}</p><h1>Rest day</h1><p class="talk">${esc(rest?.adjustmentNote ?? "Recovery is when your body gets stronger. A relaxed walk is a bonus, not a must.")}</p></section>`;
    }
    const main = list[0]!;
    const res = resistanceOf(main);
    const r = rpeRange(main.rpeTarget);
    const cue = getCue(S.setup?.cue);
    const then = list.slice(1).map((s) => `${s.title.charAt(0).toLowerCase()}${s.title.slice(1)}, ${s.targetMinutes} min`).join(" and ");
    return `<section class="console" aria-label="${esc(when)}'s workout"><p class="when">${esc(when)}</p><h1>${esc(main.title)}</h1>
      <div class="readouts"><div><b>${main.targetMinutes}</b><span>minutes</span></div>${r ? `<div><b>${r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`}</b><span>effort of 10</span></div>` : ""}${res ? `<div><b>${res}</b><span>resistance</span></div>` : ""}</div>
      ${meter(main.rpeTarget)}
      <p class="talk">${esc(main.kind === "ride" ? INTENSITY_GUIDE[main.intensity].talk : main.detail.howHard.replace(/([^.])$/, "$1."))}${then ? ` Then ${esc(then)}.` : ""}</p>
      ${coachLed(main) ? (() => { const rr = routinesOf(sel, main).main; if (!rr) return ""; const w = trainerWorkout(rr, { light: main.adjusted }); return `<p class="plan">${esc(w.summary)}.</p>`; })() : ""}
      ${cue && sel === today() ? `<p class="plan">${esc(cue.plan)}</p>` : ""}</section>`;
  }

  /** Captured on Android Chrome so the hint can offer a one-tap install. */
  let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e as Event & { prompt(): Promise<void> }; render(); });
  window.addEventListener("appinstalled", () => { installPrompt = null; try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ } render(); });

  /** Opened in a browser tab rather than from the Home Screen: say how to install it. */
  function installHint(first = false): string {
    if (IN_CLAUDE || INSTALLED) return "";
    try { if (!first && localStorage.getItem(HINT_KEY)) return ""; } catch { /* ignore */ }
    const how = installPrompt
      ? `<button class="btn wide" data-act="install">Add to Home Screen</button>`
      : IS_IOS
        ? `<p>In Safari, tap the Share button (the square with an arrow), then <b>Add to Home Screen</b>. Open the coach from that icon from now on, so your plan stays put.</p>`
        : `<p>Open your browser's menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>`;
    // iPhone keeps a Home Screen app's storage apart from Safari's, so a plan made here wouldn't follow the icon.
    const why = first && IS_IOS ? `<p class="small mute">Do this before you set up: your iPhone keeps the Home Screen app's data separate from Safari's.</p>` : "";
    return `<section class="card install"><h3>${first ? "First, put the coach on your Home Screen" : "Put the coach on your Home Screen"}</h3>${how}${why}${first ? "" : `<button class="link" data-act="hint-hide">Hide this</button>`}</section>`;
  }

  /** Everyone else's day at a glance: partners who train side by side tend to keep going. */
  function togetherCard(): string {
    const others = people.list.filter((p) => p.id !== people.active).map((p) => {
      const st = dayStatus(ensureWeek(liftScreeningHold(readLocal(p.id)), today()), today());
      return st ? { p, st } : null;
    }).filter((x): x is { p: (typeof people.list)[number]; st: NonNullable<ReturnType<typeof dayStatus>> } => !!x);
    if (!others.length) return "";
    const line = ({ p, st }: (typeof others)[number]) => `<li class="${st.done ? "done" : ""}"><b>${esc(labelOf(people, p.id))}</b> <span>${st.rest ? "Rest day" : `${esc(st.title)}, ${st.minutes} min`}</span> <small>${st.rest ? "" : st.done ? "Done" : "Not yet"}</small></li>`;
    return `<section class="card together"><h3>Together today</h3><ul class="plain">${others.map(line).join("")}</ul>
      <p class="small mute">People are more likely to stay active when their partner is too. Same time, same bike, back to back works.</p></section>`;
  }

  function peopleBar(): string {
    if (IN_CLAUDE || people.list.length < 2) return "";
    return `<div class="people" role="group" aria-label="Who's using the app">${people.list.map((p) => `<button type="button" data-act="person" data-id="${esc(p.id)}" aria-pressed="${p.id === people.active}">${esc(labelOf(people, p.id))}</button>`).join("")}</div>`;
  }

  function switchTo(id: string) {
    writeLocal();
    people = { ...people, active: id };
    savePeople();
    S = ensureWeek(liftScreeningHold(readLocal()), today());
    sel = today();
    setupStep = 0;
    flash = calNote = breakNote = "";
    calHtml = breakHtml = backupHtml = importNote = "";
  }

  function peopleCard(): string {
    if (IN_CLAUDE) return "";
    const rows = people.list.map((p) => `<div class="logged"><span>${esc(labelOf(people, p.id))}${p.id === people.active ? " (using now)" : ""}</span>${p.id === MAIN_ID ? "" : `<button class="link danger" data-act="person-remove" data-id="${esc(p.id)}">Remove</button>`}</div>`).join("");
    return `<section class="card" id="people-card"><h3>People</h3>
      <p class="small">Each person gets their own plan, check-ins and progress on this phone. Switch at the top of the screen.</p>
      ${people.list.length > 1 ? rows : ""}
      ${people.list.length < MAX_PEOPLE ? `<form id="add-person" class="row"><label class="grow"><span class="sr">First name</span><input name="name" maxlength="24" placeholder="First name" autocomplete="off" required></label><button class="btn ghost">Add a person</button></form>` : ""}</section>`;
  }

  function todayView(): string {
    if (!S.setup) return setupView();
    const out: string[] = [consoleHtml(), installHint()];
    if (sel !== today()) out.push(`<p><button class="link" data-act="back">Back to today</button></p>`);
    if (isOnHold(S) && S.safety) {
      out.push(`<section class="card"><h3>What the check found</h3>${S.safety.reasons.map((r) => `<p>${esc(r)}</p>`).join("")}
        <p>This page won't suggest workouts until a clinician has cleared you.</p>
        <button class="btn wide" data-act="cleared">A clinician has cleared me to exercise</button></section>`);
      return out.join("");
    }
    const sessions = sessionsFor(S, sel);
    const training = sessions.some((s) => s.kind !== "rest");
    if (sel === today()) {
      const note = missedNote(missedInARow(S, sel));
      if (note && training) out.push(`<p class="nudge"><b>${esc(note.title)}</b> ${esc(note.text)}</p>`);
    }
    const rows: string[] = [];
    if (training && sel === today()) rows.push(bikeItem());
    if (training || S.checkins[sel]) rows.push(checkinItem(sel));
    for (const s of sessions) if (s.kind !== "rest") rows.push(sessionItem(sel, s));
    const rest = sessions.find((s) => s.kind === "rest");
    if (!training && rest?.detail.addOns?.length) rows.push(item(`rest-${sel}`, { title: "Optional on a rest day", meta: esc(rest.detail.addOns.map((o) => o.title.replace(/^Optional: /, "")).join(", ")), state: "info", body: `<p class="small mute">Nothing here is required. Pick one if you feel like moving.</p>${options(rest.detail.addOns)}` }));
    if (sel === today() && S.setup.dumbbellsLb === undefined) rows.push(item("weights", { title: "Got weights?", meta: "Dumbbells or a kettlebell: add them and strength days use them", state: "info", body: `<p>Once you've learned the moves without weight, the plan swaps in your dumbbells or kettlebell: which one for each move, and what to grab when a Peloton instructor says light, medium or heavy.</p><a class="btn ghost wide" href="#setup">Add your weights</a>` }));
    rows.push(deskBreakItem(sel), habitItem(sel), familyItem(sel));
    const extras = Object.entries(S.logs).filter(([, l]) => l.date === sel && l.slot === null);
    if (extras.length) rows.push(item("extras", { title: "Also done", meta: esc(extras.map(([, l]) => `${l.title.toLowerCase()} ${l.minutes} min`).join(", ")), state: "done", body: extras.map(([k, l]) => `<div class="logged"><span>${esc(l.title)}, ${l.minutes} min</span><button class="link" data-act="undo" data-key="${esc(k)}">Remove</button></div>`).join("") }));
    const rec = S.weeks[weekStart(sel)];
    if (rec?.note && sel === today()) rows.push(item("note", { title: "Coach's note", meta: esc(rec.note.title), state: "info", body: rec.note.lines.map((l) => `<p>${esc(l)}</p>`).join("") }));
    if (sel === today()) rows.push(learnItem(sel));
    if (sel === today() && !IN_CLAUDE && backupDue(S, today())) rows.push(item("backup-due", { title: "Time for a backup", meta: S.backedUpAt ? `Last one ${esc(fmtDay(S.backedUpAt, { month: "short", day: "numeric" }))}` : "Your plan lives only on this phone", state: "info", body: `<p>A backup file keeps your workouts and progress safe if this phone is lost, reset or replaced. It takes a few seconds.</p><button class="btn ghost wide" data-act="backup">Download a backup</button>${backupHtml ? `<p class="small" role="status">${backupHtml}</p>` : ""}` }));
    out.push(`<div class="items">${rows.join("")}</div>`);
    if (sel === today()) out.push(togetherCard());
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
      const ss = sessionsFor(S, d).filter((s) => s.kind !== "rest");
      const logs = ss.map((s) => S.logs[logKey(d, s.slot)]);
      const state = !ss.length ? "rest" : logs.every((l) => l?.status === "done") ? "done" : logs.some((l) => l) ? "part" : d < today() ? "missed" : "todo";
      const what = ss.length ? ss.map((s) => `${esc(s.title)} <span class="mute">${s.targetMinutes} min</span>`).join("<br>") : `<span class="mute">Rest</span>`;
      return `<button class="day s-${state}${d === today() ? " now" : ""}" data-act="pick" data-date="${d}"><span class="d"><b>${esc(fmtDay(d, { weekday: "short" }))}</b><small>${esc(fmtDay(d, { day: "numeric" }))}</small></span><span class="w">${what}</span><span class="mark" aria-label="${state === "done" ? "Done" : state === "missed" ? "Not done" : state === "part" ? "Partly done" : ""}"></span></button>`;
    }).join("");
    const thisWeek = ws === weekStart(today());
    return `<div class="weekhead"><button class="arrow" data-act="prevweek" aria-label="Previous week">‹</button><div><p class="kicker">${thisWeek ? "This week" : `Week of ${esc(fmtDay(ws, { month: "long", day: "numeric" }))}`}</p><h1>Level ${plan.level}</h1></div><button class="arrow" data-act="nextweek" aria-label="Next week">›</button></div>
      <p class="lede">${esc(level.focus)}${S.weeks[ws]?.deload ? " This is a lighter week on purpose." : ""}</p>
      <div class="bar" role="img" aria-label="${st.completedMinutes} of ${st.plannedMinutes} minutes done"><i style="width:${pct}%"></i></div>
      <p class="small"><b>${st.completedMinutes}</b> of ${st.plannedMinutes} planned minutes</p>
      <div class="days">${rows}</div>
      ${plan.notes.map((n) => `<p class="small mute">${esc(n)}</p>`).join("")}
      ${ws >= weekStart(today()) ? `<button class="btn ghost wide" data-act="calendar">Add this week to ${IN_CLAUDE ? "Google Calendar" : "my calendar"}</button>${calNote ? `<p class="small" role="status">${esc(calNote)}</p>` : calHtml ? `<p class="small" role="status">${calHtml}</p>` : ""}` : ""}`;
  }

  /** What the imported Peloton file says this person likes. */
  function pelotonCard(): string {
    const f = favs();
    if (!f.total) return "";
    const kinds = f.disciplines.slice(0, 4).map((d) => `<div><b>${d.count}</b><span>${esc(d.name === "cycling" ? (d.count === 1 ? "ride" : "rides") : DISCIPLINE_WORD[d.name] ?? d.name.replace(/_/g, " "))}</span></div>`).join("");
    const who = Object.entries(f.instructors).sort((a, b) => b[1][0]!.count - a[1][0]!.count).slice(0, 3)
      .map(([d, xs]) => `<li><span class="mute">${esc((DISCIPLINE_WORD[d] ?? d).replace(/^./, (c) => c.toUpperCase()))}:</span> ${names(xs)}</li>`).join("");
    return `<section class="card" id="peloton"><h3>Your Peloton favorites</h3>
      <p class="small mute">From the ${f.total === 1 ? "1 class" : `${f.total} classes`} in your Peloton file over the last year.</p>
      <div class="figs">${kinds}</div>
      ${who ? `<h4>Instructors you keep coming back to</h4><ul class="plain fav-list">${who}</ul>` : ""}
      ${f.classTypes.length ? `<h4>Class types you take most</h4><p>${f.classTypes.map((t) => esc(t.name)).join(", ")}.</p>` : ""}
      <p class="small mute">When a workout's search steps match one of these, they name your favorite instructors so you can add the Instructor filter. The plan still sets the length and effort.</p></section>`;
  }

  /** The five phases of the year in plain words. */
  const PHASE_PLAIN: Record<number, string> = { 1: "Build the habit", 2: "Build your engine", 3: "Add some structure", 4: "Get properly fit", 5: "Keep it for life" };

  let backupHtml = "";
  let pendingDownload: PocketState | null = null;

  async function downloadBackup() {
    const snapshot = S;
    const owner = people.active;
    const name = `ride-coach-backup-${today()}.json`;
    const data = backupOf(snapshot, new Date());
    const type = "application/json";
    pendingDownload = null;
    try {
      const file = new File([data], name, { type });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        if (owner !== people.active || S !== snapshot) return;
        backupHtml = "Sharing completed. Check that the file is where you wanted it.";
        update({ ...S, backedUpAt: today() });
        return;
      }
      const url = saveFile(name, type, data);
      pendingDownload = snapshot;
      backupHtml = `Check your downloads for the backup.${fileLink(url, "Open it")} <button class="btn ghost" data-act="confirm-backup">I saved the file</button>`;
    } catch {
      if (owner !== people.active || S !== snapshot) return;
      backupHtml = "Backup cancelled or unavailable. Please try again.";
    }
    render();
  }
  function youView(): string {
    if (!S.setup) return setupView();
    const cur = S.weeks[weekStart(today())]?.level ?? S.setup.startLevel;
    const phases = LEVELS.reduce<{ name: string; levels: number[]; span: string[] }[]>((acc, l) => {
      const last = acc[acc.length - 1];
      const name = PHASE_PLAIN[l.phase] ?? l.phaseName;
      if (last && last.name === name) { last.levels.push(l.level); last.span.push(l.nominalWeeks); } else acc.push({ name, levels: [l.level], span: [l.nominalWeeks] });
      return acc;
    }, []);
    /** "Weeks 1–2" and "Weeks 3–4" become "Weeks 1–4". */
    const spanOf = (sp: string[]) => { const a = /^(\S+) (\d+)/.exec(sp[0]!); const z = /(\d+)\s*$/.exec(sp[sp.length - 1]!); return a && z ? `${a[1]} ${a[2]}–${z[1]}` : sp.join(", "); };
    const ladder = phases.map((ph) => {
      const lo = ph.levels[0]!, hi = ph.levels[ph.levels.length - 1]!;
      const state = cur > hi ? "past" : cur >= lo ? "now" : "";
      return `<li class="${state}"><b>${lo === hi ? lo : `${lo}–${hi}`}</b><div><span>${esc(ph.name)}</span><small>${state === "now" ? `You're at level ${cur}. ` : ""}${esc(spanOf(ph.span))}</small></div></li>`;
    }).join("");
    const weeks = Object.keys(S.weeks).sort().slice(-8);
    const stats = weeks.map((w) => weekStats(S, w));
    const max = Math.max(30, ...stats.map((s) => Math.max(s.plannedMinutes, s.completedMinutes)));
    const bars = stats.map((s) => `<div class="wk"><span>${esc(fmtDay(s.weekStart, { month: "short", day: "numeric" }))}</span><div class="track"><i class="plan" style="width:${(s.plannedMinutes / max) * 100}%"></i><i class="done" style="width:${(s.completedMinutes / max) * 100}%"></i></div><b>${s.completedMinutes}</b></div>`).join("");
    const done = Object.values(S.logs).filter((l) => l.status === "done");
    const total = done.reduce((a, l) => a + l.minutes, 0);
    const notes = Object.entries(S.weeks).filter(([, w]) => w.note).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 4);
    return `<h1>Your progress</h1>
      <div class="figs big"><div><b>${done.length}</b><span>workouts</span></div><div><b>${total}</b><span>minutes</span></div><div><b>${cur}</b><span>level of 10</span></div></div>
      <section class="card"><h3>Minutes each week</h3>${bars ? `<p class="small mute"><i class="key done"></i> done <i class="key plan"></i> planned</p>${bars}` : `<p class="mute">Your weeks show up here.</p>`}</section>
      <section class="card"><h3>Your year</h3><p class="small mute">You move up after two or three weeks that felt manageable with nothing hurting. The weeks are a rough guide.</p><ol class="ladder">${ladder}</ol></section>
      ${movesCard()}
      ${notes.length ? `<section class="card"><h3>Coach's notes</h3>${notes.map(([w, r]) => `<p><b>Week of ${esc(fmtDay(w, { month: "short", day: "numeric" }))}: ${esc(r.note!.title)}.</b> ${esc(r.note!.lines.join(" "))}</p>`).join("")}</section>` : ""}
      <section class="card" id="why"><details class="sub"><summary>Why this plan works</summary>
        ${PRINCIPLES.map((p) => `<h4>${esc(p.title)}</h4><p>${esc(p.text)}</p><p class="small mute">${p.evidence.map((id) => esc(EVIDENCE[id]!.short)).join("; ")}</p>`).join("")}
        <p class="small mute">This is general fitness coaching, not medical advice.</p></details></section>
      ${pelotonCard()}
      ${connectSection()}
      <section class="card" id="settings"><details class="sub"${view === "setup" ? " open" : ""}><summary>Change your plan</summary>${setupForm()}</details></section>
      ${peopleCard()}
      <section class="card"><h3>Your data</h3><p class="small">${esc(storeNote)}</p>
        ${IN_CLAUDE ? "" : `<div class="row"><button class="btn ghost" data-act="backup">Download a backup</button><label class="file">Restore a backup<input id="restore" type="file" accept=".json,application/json"></label></div>
        ${backupHtml ? `<p class="small" role="status">${backupHtml}</p>` : ""}`}
        <button class="link danger" data-act="reset">Start over and erase everything</button><div id="reset-confirm"></div></section>`;
  }

  /** Each move the user has rated, and what their answers do next time. */
  function movesCard(): string {
    const hist = feelHistory(S, addDays(today(), 1));
    const keys = [...new Set(Object.values(S.feel ?? {}).flatMap((m) => Object.keys(m)))].sort((a, b) => hist(b).length - hist(a).length);
    if (!keys.length) return "";
    const lim = new Set(S.safety?.constraints.limitations ?? []);
    const rows = keys.slice(0, 10).map((k) => {
      const ex = getExercise(k);
      const h = hist(k);
      if (!ex || !h.length) return "";
      const base = { exerciseKey: k, sets: ex.dose.sets, restSec: 0, ...(ex.dose.reps !== undefined ? { reps: ex.dose.reps } : { seconds: ex.dose.seconds ?? 20 }) };
      const next = feltBlock(base, hist, lim).note ?? "Same as planned.";
      return `<li><b>${esc(ex.name)}</b> <span class="small mute">${plural(h.length, "answer")}, last ${esc(FEEL_LABEL[h[h.length - 1]!].toLowerCase())}</span><br><span class="small">Next time: ${esc(next.charAt(0).toLowerCase() + next.slice(1))}</span></li>`;
    }).join("");
    return `<section class="card"><h3>Your moves</h3><p class="small mute">How your "how did it feel" answers are shaping each move. Two "too easy" in a row adds a little; one "too hard" takes a little off.</p><ul class="plain moves-you">${rows}</ul></section>`;
  }

  const JOINTS = ["knee", "hip", "low_back", "shoulder", "neck", "ankle", "wrist"];

  /** Which onboarding step is showing, so a re-render keeps the place. */
  let setupStep = 0;

  function setupForm(): string {
    const st = S.setup ?? { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1 };
    const dayOrder = [1, 2, 3, 4, 5, 6, 0];
    const days = dayOrder.map((d) => `<label class="seg"><input type="checkbox" name="days" value="${d}"${st.days.includes(d) ? " checked" : ""}><span>${WEEKDAY_NAMES[d]!.slice(0, 3)}</span></label>`).join("");
    const rest = dayOrder.map((d) => `<option value="${d}"${st.restDay === d ? " selected" : ""}>${WEEKDAY_NAMES[d]}</option>`).join("");
    const pick = (name: string, vals: number[], cur: number) => `<select id="su-${name}" name="${name}">${vals.map((v) => `<option value="${v}"${v === cur ? " selected" : ""}>${v} min</option>`).join("")}</select>`;
    const sore = new Set((S.safety?.constraints.limitations ?? []).map((l) => l.replace(/_pain$/, "")));
    const joints = JOINTS.map((j) => `<label class="seg"><input type="checkbox" name="joint" value="${j}"${sore.has(j) ? " checked" : ""}><span>${j.replace("_", " ")}</span></label>`).join("");
    const me = people.list.find((p) => p.id === people.active);
    const first = !S.setup;
    const steps: [string, string][] = [
      ["About you", `${IN_CLAUDE ? "" : `<label>First name <input name="pname" maxlength="24" autocomplete="given-name" value="${esc(me?.name ?? "")}" placeholder="Optional"></label>`}
        ${first ? `<fieldset><legend>Where are you starting?</legend>
        <label class="chk"><input type="radio" name="start" value="1" checked> <span><b>New to exercise, or it's been a while.</b> Start with short, easy sessions.</span></label>
        <label class="chk"><input type="radio" name="start" value="3"> <span><b>I already ride 2–3 times a week.</b> Skip the first few weeks.</span></label></fieldset>` : ""}
        <fieldset><legend>Any joints that give you trouble?</legend><div class="segs">${joints}</div></fieldset>
        <p class="small mute">The plan skips moves that load these. Leave them all off if nothing bothers you.</p>`],
      ["Your week", `<fieldset><legend>Days you can work out</legend><div class="segs seven">${days}</div></fieldset>
        <p class="small mute">Pick at least two. Three to five is the sweet spot while you build the habit.</p>
        <label>Rest day <select id="su-rest" name="rest">${rest}</select></label>
        <div class="pair"><label>When will you ride? <select id="su-cue" name="cue"><option value="">I'll decide each day</option>${WORKOUT_CUES.map((c) => `<option value="${c.key}"${st.cue === c.key ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>
        <label>Usual time <input id="su-time" name="time" type="time" value="${esc(st.workoutTime ?? "18:00")}"></label></div>
        <p class="small mute">Deciding when in advance makes you much more likely to follow through. The time is used for calendar reminders.</p>`],
      ["Your time", `<fieldset><legend>Longest workout you can fit</legend><div class="pair"><label>Weekdays ${pick("typical", [15, 20, 30, 45, 60], st.typicalMinutes)}</label><label>Weekends ${pick("weekend", [15, 20, 30, 45, 60], st.weekendMinutes ?? 45)}</label></div></fieldset>
        <p class="small mute">Every workout fits inside this. Once you're fitter, short on time means harder minutes rather than fewer workouts.</p>
        <label>On a really busy day ${pick("busy", [10, 15, 20], st.busyDayMinutes)}</label>
        <p class="small mute">Bad days happen, especially with kids. A short session keeps the streak alive and counts.</p>`],
      ["Your gear", `<fieldset><legend>Dumbbell pairs you own (lb)</legend><div class="segs">${DUMBBELL_SIZES_LB.map((n) => `<label class="seg"><input type="checkbox" name="db" value="${n}"${st.dumbbellsLb?.includes(n) ? " checked" : ""}><span>${n}</span></label>`).join("")}</div></fieldset>
        <p class="small mute">Tick every pair, or none. Weights come in after four weeks of learning the moves without them.</p>
        <fieldset><legend>Kettlebell (lb)</legend><div class="segs"><label class="seg"><input type="radio" name="kb" value="0"${st.kettlebellLb ? "" : " checked"}><span>None</span></label>${KETTLEBELL_SIZES_LB.map((n) => `<label class="seg"><input type="radio" name="kb" value="${n}"${st.kettlebellLb === n ? " checked" : ""}><span>${n}</span></label>`).join("")}</div></fieldset>
        <p class="small mute">Not sure? It's usually printed on the side; 8 kg is about 18 lb. A kettlebell deadlift comes in after four weeks, and swings after eight.</p>
        <fieldset><legend>Peloton classes besides the bike</legend>${PELOTON_EXTRAS.map((x) => `<label class="chk"><input type="checkbox" name="extra" value="${x.key}"${(st.extras ?? ALL_EXTRAS).includes(x.key) ? " checked" : ""}> <span><b>${esc(x.label)}.</b> ${esc(x.what)}</span></label>`).join("")}</fieldset>`],
    ];
    if (!first) return `<form id="setup">${steps.map(([h, b]) => `<h3>${h}</h3>${b}`).join("")}<button class="btn wide">Save changes</button></form>`;
    const n = steps.length;
    const at = Math.min(setupStep, n - 1);
    return `<form id="setup" class="stepped" data-step="${at}">
      <div class="stepper" aria-hidden="true">${steps.map((_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</div>
      ${steps.map(([h, b], i) => `<fieldset class="step${i === at ? " on" : ""}" data-i="${i}" aria-labelledby="st-${i}">
        <p class="kicker">Step ${i + 1} of ${n}</p><h2 id="st-${i}" tabindex="-1">${h}</h2>${b}
        <p class="step-err alert" role="alert"></p>
        <div class="row">${i ? `<button type="button" class="btn ghost" data-act="step" data-to="${i - 1}">Back</button>` : ""}${i < n - 1 ? `<button type="button" class="btn" data-act="step" data-to="${i + 1}">Next</button>` : `<button class="btn">Build my plan</button>`}</div>
      </fieldset>`).join("")}
    </form>`;
  }

  /** What a day looks like, shown before setup. A made-up example, labelled as one. */
  function sampleConsole(): string {
    return `<section class="console sample" aria-label="Example of a day"><p class="when">Example: a Tuesday in week one</p><h1>Easy ride</h1>
      <div class="readouts"><div><b>15</b><span>minutes</span></div><div><b>3–4</b><span>effort of 10</span></div><div><b>30–40</b><span>resistance</span></div></div>
      ${meter("3–4 out of 10")}<p class="talk">Pick a 15-minute low-impact ride. You should be able to talk the whole time.</p></section>`;
  }

  function setupView(): string {
    return `<div class="welcome"><h1>A coach for the bike you already have</h1>
      <p class="lede">Tell it your days, your time and your gear. Each day it says which Peloton class to take and how hard to go, using what exercise research says works for beginners.</p>
      ${sampleConsole()}${installHint(true)}</div>${setupForm()}`;
  }

  function render() {
    const open = [...document.querySelectorAll("details[id][open]")].map((d) => d.id);
    const tab = view === "progress" || view === "setup" ? "you" : view;
    document.querySelectorAll("nav a").forEach((a) => a.setAttribute("aria-current", a.getAttribute("href") === `#${tab}` ? "page" : "false"));
    document.body.classList.toggle("first", !S.setup);
    const body = !S.setup ? setupView() : tab === "week" ? weekView() : tab === "food" ? foodView() : tab === "you" ? youView() : todayView();
    const warn = saveFailed ? `<p class="note" role="alert"><b>This phone didn't save your last change.</b> Its storage may be full, or blocked (private browsing does this).${IN_CLAUDE ? "" : ` <a href="#you">Download a backup</a> so nothing is lost.`}</p>` : "";
    $("#view").innerHTML = warn + (flash ? `<p class="flash" role="status">${esc(flash)}</p>` : "") + body;
    $("#date").textContent = fmtDay(today());
    $("#people").innerHTML = peopleBar();
    for (const id of open) (document.getElementById(id) as HTMLDetailsElement | null)?.setAttribute("open", "");
  }

  // ---------------------------------------------------------------- events
  window.addEventListener("hashchange", () => {
    view = (location.hash.slice(1) || "today") as View;
    flash = "";
    render();
    window.scrollTo(0, 0);
  });
  // Another open copy of the app saved: pick up its changes so this one doesn't write over them.
  window.addEventListener("storage", (e) => {
    if (e.key !== keyOf(people.active) || !e.newValue || e.newValue === JSON.stringify(S)) return;
    S = ensureWeek(liftScreeningHold(readLocal()), today());
    render();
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
    if (f.id === "add-person") {
      const name = String(fd.get("name") ?? "").trim();
      if (!name) return;
      // Add them without making them active yet, so switching saves the current plan under its own key.
      const added = addPerson(people, name, `p${Date.now().toString(36)}`);
      if (added === people) return;
      people = { ...added, active: people.active };
      switchTo(added.active);
      location.hash = "today";
      render();
      return;
    }
    if (f.id === "family") {
      const a = getFamilyActivity(String(fd.get("fam")));
      if (!a) return;
      const date = f.dataset.date as ISODate;
      const minutes = Math.max(1, Math.min(240, Number(fd.get("minutes")) || a.minutes));
      const id = `family:${Date.now().toString(36)}`;
      const entry: LogEntry = { date, slot: null, kind: "walk", title: a.title, status: "done", minutes, rpe: null, pain: false, source: "manual", ext: id };
      update({ ...S, logs: { ...S.logs, [`x-${id}`]: entry } }, `Logged ${a.title.toLowerCase()}, ${minutes} min. Nice.`);
      return;
    }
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
      // No health questionnaire (the owner's choice, D-037): only sore joints shape the plan.
      const res = evaluateScreening({ ...EMPTY_SCREENING, jointProblems: fd.getAll("joint").map(String) });
      const setup = { days, restDay: Number(fd.get("rest")), typicalMinutes: Number(fd.get("typical")), weekendMinutes: Number(fd.get("weekend")) || 45, busyDayMinutes: Number(fd.get("busy")), startLevel: S.setup?.startLevel ?? Number(fd.get("start") ?? 1), workoutTime: /^\d{2}:\d{2}$/.test(String(fd.get("time"))) ? String(fd.get("time")) : "18:00", cue: getCue(String(fd.get("cue")))?.key, startedOn: S.setup?.startedOn ?? today(), dumbbellsLb: fd.getAll("db").map(Number).filter((n) => n > 0), kettlebellLb: Number(fd.get("kb")) > 0 ? Number(fd.get("kb")) : null, extras: fd.getAll("extra").map(String).filter((k): k is PelotonExtra => (ALL_EXTRAS as string[]).includes(k)) };
      const first = !S.setup;
      if (!IN_CLAUDE && fd.get("pname") !== null) { people = renamePerson(people, people.active, String(fd.get("pname"))); savePeople(); }
      update({ ...S, setup, safety: { level: res.level, reasons: res.reasons, constraints: res.constraints, cleared: false } }, first ? "Your plan is ready." : "Saved.");
      if (first) { setupStep = 0; location.hash = "today"; }
    }
  });

  document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (!b) return;
    const act = b.dataset.act;
    if (act === "step") {
      const f = b.closest("form") as HTMLFormElement;
      const to = Number(b.dataset.to);
      const cur = Number(f.dataset.step ?? 0);
      const err = f.querySelector(`.step[data-i="${cur}"] .step-err`) as HTMLElement | null;
      if (to > cur && f.querySelector(`.step[data-i="${cur}"] input[name="days"]`) && new FormData(f).getAll("days").length < 2) {
        if (err) err.textContent = "Pick at least two days.";
        return;
      }
      if (err) err.textContent = "";
      setupStep = to;
      f.dataset.step = String(to);
      f.querySelectorAll<HTMLElement>(".step").forEach((x) => x.classList.toggle("on", x.dataset.i === String(to)));
      f.querySelectorAll(".stepper i").forEach((x, i) => x.classList.toggle("on", i <= to));
      window.scrollTo(0, 0);
      document.getElementById(`st-${to}`)?.focus();
      return;
    }
    if (act === "feel" && b.dataset.key && b.dataset.ex) {
      const v = b.dataset.v as Feel;
      const cur = S.feel?.[b.dataset.key]?.[b.dataset.ex];
      // Tapping the chosen answer again takes it back.
      update(setFeel(S, b.dataset.key, b.dataset.ex, cur === v ? null : v));
      return;
    }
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
    } else if (act === "break-cal" && !IN_CLAUDE) {
      calendarFileForBreaks();
    } else if (act === "calendar" && !IN_CLAUDE) {
      calendarFileForWeek();
    } else if (act === "health-paste") {
      const read = navigator.clipboard?.readText ? navigator.clipboard.readText().catch(() => "") : Promise.resolve("");
      void read.then((text) => {
        if (text.trim()) { pasteHealth(text); return; }
        pasteNote = "This phone didn't share the clipboard. Open \"Paste it yourself\" below, long-press the box and choose Paste.";
        render();
        const d = document.querySelector<HTMLDetailsElement>("#connect details.sub");
        if (d) d.open = true;
      });
    } else if (act === "health-text") {
      pasteHealth((document.getElementById("health-text") as HTMLTextAreaElement | null)?.value ?? "");
    } else if (act === "backup") {
      void downloadBackup();
    } else if (act === "confirm-backup") {
      backupHtml = "";
      if (pendingDownload === S) update({ ...S, backedUpAt: today() });
      else { backupHtml = "Your data changed. Download a fresh copy."; render(); }
      pendingDownload = null;
    } else if (act === "install" && installPrompt) {
      void installPrompt.prompt();
      installPrompt = null;
    } else if (act === "person" && b.dataset.id && b.dataset.id !== people.active) {
      switchTo(b.dataset.id);
      render();
      window.scrollTo(0, 0);
    } else if (act === "person-remove" && b.dataset.id) {
      const id = b.dataset.id;
      if (!confirm(`Remove ${labelOf(people, id)} and erase their plan from this phone?`)) return;
      if (id === people.active) switchTo(MAIN_ID);
      try { localStorage.removeItem(keyOf(id)); } catch { /* ignore */ }
      people = removePerson(people, id);
      savePeople();
      render();
    } else if (act === "hint-hide") {
      try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ignore */ }
      render();
    } else if (act === "break-cal") {
      breakNote = "Adding reminders…";
      render();
      void addDeskBreakReminders();
    } else if (act === "calendar") {
      calNote = "Adding to your calendar…";
      render();
      void addWeekToCalendar();
    } else if (act === "reset") {
      $("#reset-confirm").innerHTML = `<p>This erases ${IN_CLAUDE ? "your plan, check-ins and logs on every device" : `${esc(labelOf(people, people.active))}'s plan, check-ins and logs on this phone`}.</p><button class="btn danger" data-act="reset-yes">Erase everything</button> <button class="link" data-act="reset-no">Keep my data</button>`;
    } else if (act === "reset-no") {
      $("#reset-confirm").innerHTML = "";
    } else if (act === "reset-yes") {
      const keep = new Set(docsOf(S).keys());
      S = { ...EMPTY_STATE };
      if (db && uid && remoteReady) for (const id of keep) { const ref = db.doc(`data/users/${uid}/${id}`); written.set(id, "{}"); writing = writing.then(() => ref.set({})).catch(() => undefined); }
      try { localStorage.removeItem(keyOf(people.active)); } catch { /* ignore */ }
      sel = today();
      setupStep = 0;
      location.hash = "setup";
      render();
    }
  });

  let restTimer: ReturnType<typeof setInterval> | null = null;
  document.addEventListener("change", async (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.set) {
      const k = t.dataset.set;
      if (t.checked) ticked.add(k); else ticked.delete(k);
      const out = document.getElementById(`rest-${k.split("|")[0]}`);
      if (restTimer) clearInterval(restTimer);
      if (!out) return;
      const restSec = Number(t.dataset.rest);
      if (!t.checked || !restSec) { out.textContent = ""; return; }
      let left = restSec;
      out.textContent = `Rest ${left} seconds`;
      restTimer = setInterval(() => {
        left -= 1;
        out.textContent = left > 0 ? `Rest ${left} seconds` : "Rest's up. Next set when you're ready.";
        if (left <= 0 && restTimer) clearInterval(restTimer);
      }, 1000);
      return;
    }
    if (t.id === "health" && t.files?.[0]) { void importHealthFile(t.files[0]); return; }
    if (t.id === "restore" && t.files?.[0]) {
      const restored = parseBackup(await t.files[0].text());
      if (!restored) { backupHtml = esc("That isn't a backup from this app, so nothing changed."); render(); return; }
      backupHtml = "";
      sel = today();
      update(liftScreeningHold(restored), "Backup restored.");
      return;
    }
    if (t.name === "fam") {
      const a = getFamilyActivity(t.value);
      const m = document.getElementById("fam-min") as HTMLInputElement | null;
      if (a && m) m.value = String(a.minutes);
      return;
    }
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

  function pasteHealth(text: string) {
    const names: Record<string, string> = { steps: "steps", sleep_hours: "sleep", resting_hr: "resting heart rate", hrv_sdnn: "heart rate variability", active_kcal: "active calories", diet_kcal: "food calories", diet_protein_g: "protein", diet_carbs_g: "carbs", diet_fat_g: "fat", diet_fiber_g: "fiber" };
    try {
      const result = parseHealthText(text, today());
      const r = importHealth(S, result, today());
      const got = [...(result.weights.length ? ["weight"] : []), ...result.metrics.map((m) => names[m.kind]).filter((n): n is string => Boolean(n))];
      const list = got.length > 1 ? `${got.slice(0, -1).join(", ")} and ${got[got.length - 1]}` : got[0];
      pasteNote = `Brought in today's ${list}.`;
      update(r.state, pasteNote);
    } catch (e) {
      const msg = (e as Error).message;
      pasteNote = /No Apple Health numbers/.test(msg) ? 'That doesn\'t look like numbers from the Apple Health shortcut. It should look like {"steps": 8412, "weight": "201.4 lb"}.' : msg;
      render();
    }
  }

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
  if (IN_CLAUDE) void connect();
  else void navigator.storage?.persist?.().catch(() => false);
}
