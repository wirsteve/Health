import { currentPatterns } from "./patterns";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { detectIntent, type IntentResult } from "@/core/coach/intents";
import { assessText } from "@/core/safety/symptoms";
import { applyGuardrails } from "@/core/safety/guardrails";
import { getGlossaryEntry } from "@/core/training/glossary";
import { getRoutine, routinesFor } from "@/core/training/routines";
import { getLevel } from "@/core/training/levels";
import { returnFromBreak } from "@/core/training/progression";
import { COMMON_FOODS } from "@/core/food/common-foods";
import { daysBetween, todayIn } from "@/core/dates";
import { getLlm } from "@/integrations/llm";
import { getProfile, getPrivateHealth, getSafetyStatus, today as todayDate } from "./profile";
import { getPlanForDate, getProgramState, rescheduleWeek, setSymptomHold, recentWorkouts } from "./training";
import { canIHaveAnswer, daySummary, plateauExplanation, previewText, weightOverview, type LogItemInput } from "./nutrition";
import { progressOverview } from "./analytics";
import { todaysMeals } from "./meals";
import { getPermissions } from "./integrations";
import { sessionView, COACH_RULES } from "./briefings";
import { listDecisions } from "./decisions";

export type CoachAction =
  | { type: "swap_short"; plannedId: number; minutes: number; label: string }
  | { type: "swap_mobility"; plannedId: number; label: string }
  | { type: "log_food"; items: LogItemInput[]; label: string }
  | { type: "open"; href: string; label: string };

export interface CoachReply {
  text: string;
  intent: IntentResult["intent"] | "safety";
  source: "rules" | "llm" | "safety";
  actions: CoachAction[];
  violations?: string[];
}

// ---------------------------------------------------------------------------
// Memories
// ---------------------------------------------------------------------------
export async function addMemory(content: string, kind = "note", source = "user") {
  const [row] = await getDb().insert(schema.memories).values({ kind, content: content.slice(0, 500), source }).returning();
  return row!;
}
export async function listMemories() {
  return getDb().select().from(schema.memories).where(eq(schema.memories.active, true)).orderBy(desc(schema.memories.createdAt));
}
export async function forgetMemory(id: number) {
  await getDb().update(schema.memories).set({ active: false }).where(eq(schema.memories.id, id));
}

function classifyMemory(text: string): string {
  const training = /\b(instructor|class(es)?|ride|rides|riding|workout|exercise|music|stretch|yoga|strength|cycling|peloton|playlist)\b/i;
  const schedule = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mornings?|evenings?|nights?|travel(ing)?|schedule|work trip|weekends?)\b/i;
  if (/\b(injur|hurt|pain|surgery|sprain)/i.test(text)) return "injury";
  if (/\b(hate|don'?t like|dislike|can'?t stand|not a fan of)\b/i.test(text)) return training.test(text) ? "dislike" : schedule.test(text) ? "schedule" : "food_dislike";
  if (/\b(love|like|enjoy|favou?rite)\b/i.test(text)) return training.test(text) ? "instructor" : "food_like";
  if (schedule.test(text)) return "schedule";
  return "note";
}

// ---------------------------------------------------------------------------
// Deterministic facts per intent (also the complete answer when no LLM is configured)
// ---------------------------------------------------------------------------
interface Facts {
  answer: string;
  data: Record<string, unknown>;
  actions: CoachAction[];
}

async function factsFor(intent: IntentResult, message: string): Promise<Facts> {
  const t = await todayDate();
  const actions: CoachAction[] = [];
  const todays = (await getPlanForDate(t)).filter((p) => p.kind !== "rest" && p.status === "planned");
  const main = todays[0];

  switch (intent.intent) {
    case "short_on_time": {
      const minutes = intent.minutes ?? 15;
      if (!main) return { answer: `No workout is planned for today, so there's nothing to shorten. If you'd like to move, a ${minutes}-minute easy ride or walk is a great bonus.`, data: { minutes }, actions };
      if (main.targetMinutes <= minutes) {
        return {
          answer: `Good news: "${main.title}" takes about ${main.targetMinutes} minutes, so it fits. Do it as planned.`,
          data: { planned: main.title, plannedMinutes: main.targetMinutes, minutes, fits: true },
          actions,
        };
      }
      const opts = ((main.detail as Record<string, unknown>).shortOptions as Array<{ minutes: number; title: string; description: string }> | undefined) ?? [];
      const best = opts.filter((o) => o.minutes <= Math.max(minutes, 10)).sort((a, b) => b.minutes - a.minutes)[0] ?? opts[0];
      if (best) actions.push({ type: "swap_short", plannedId: main.id, minutes: best.minutes, label: `Swap to: ${best.title}` });
      return {
        answer: best
          ? `With ${minutes} minutes, swap "${main.title}" for the ${best.title}. ${best.description} A short session still counts. Tap below to swap it.`
          : `With ${minutes} minutes, do an easy ${minutes}-minute ride at a conversational pace. It still counts.`,
        data: { planned: main.title, plannedMinutes: main.targetMinutes, minutes, option: best ?? null },
        actions,
      };
    }
    case "soreness": {
      const area = intent.bodyArea ?? "muscles";
      const routine = routinesFor("mobility", 1)[0] ?? getRoutine("mobility_desk_reset");
      if (main && (main.kind === "strength" || main.intensity !== "easy")) actions.push({ type: "swap_mobility", plannedId: main.id, label: "Swap today for an easy session" });
      return {
        answer: [
          `Some ${area} soreness 1–2 days after new exercise is normal (it's called DOMS) and isn't a sign of injury. Gentle movement usually helps it fade faster than complete rest.`,
          main ? `For today: keep "${main.title}" but stay very easy — or swap it for an easy spin or mobility session.` : "Today: an easy 10–20 minute spin at low resistance or a short stretch session will help.",
          routine ? `Try the "${routine.title}" routine (${routine.minutes} min) in the Training tab.` : "",
          "Stop and check with a clinician if it's sharp pain, joint pain, swelling, or it gets worse over several days. Very dark urine with severe muscle pain needs same-day medical care.",
        ].filter(Boolean).join("\n\n"),
        data: { area, plannedToday: main?.title ?? null },
        actions,
      };
    }
    case "glossary": {
      const e = getGlossaryEntry(intent.term ?? message);
      if (!e) return { answer: "", data: { term: intent.term ?? null, found: false }, actions };
      return { answer: `**${e.term}** — ${e.explanation}\n\n_Why it matters:_ ${e.whyItMatters}`, data: { term: e.term, explanation: e.explanation, whyItMatters: e.whyItMatters }, actions };
    }
    case "can_i_have": {
      const r = await canIHaveAnswer(intent.food ?? message);
      if (!r.answer) {
        const s = await daySummary(t);
        return { answer: s.targets ? `Yes — no food is off-limits. You have about ${s.targets.calories - s.totals.kcal} kcal left today (estimate). Pair it with vegetables or a lean protein and enjoy it.` : "Yes — no food is off-limits. Add your weight in Settings so I can put it in context.", data: { remainingKcal: s.targets ? s.targets.calories - s.totals.kcal : null }, actions };
      }
      return { answer: r.answer, data: { items: r.items }, actions };
    }
    case "restaurant": {
      const chain = COMMON_FOODS.filter((f) => /restaurant|chain|fast food/i.test(f.source) && message.toLowerCase().split(/\W+/).some((w) => w.length > 3 && (f.name.toLowerCase().includes(w) || f.aliases.some((a) => a.includes(w))))).slice(0, 4);
      const s = await daySummary(t);
      const left = s.targets ? s.targets.calories - s.totals.kcal : null;
      return {
        answer: [
          left != null ? `You have roughly ${left} kcal left today (estimate).` : "",
          "Restaurant playbook:",
          "- Build around a lean protein (grilled chicken, fish, steak, beans).",
          "- Ask for a vegetable side or salad; get sauces and dressings on the side.",
          "- Pick one 'extra' (fries, bread, dessert, or a drink) rather than all of them — or share it.",
          "- Box half if portions are huge; it's tomorrow's lunch.",
          "- Restaurant meals are often high in sodium: drink water and keep the rest of the day lower-salt.",
          "- Nut allergy: tell the server about the peanut/tree-nut allergy and ask about shared fryers and sauces (pesto, satay, some dressings and desserts).",
          chain.length ? `\nTypical estimates: ${chain.map((c) => `${c.name} ≈ ${c.nutrients.kcal} kcal`).join("; ")}.` : "",
          "Log it afterward by describing it — an estimate is fine.",
        ].filter(Boolean).join("\n"),
        data: { remainingKcal: left, chainItems: chain.map((c) => ({ name: c.name, kcal: c.nutrients.kcal, proteinG: c.nutrients.proteinG })) },
        actions,
      };
    }
    case "missed_workouts": {
      const result = await rescheduleWeek(t);
      const last = (await recentWorkouts(120))[0];
      const daysOff = last ? daysBetween(todayIn((await getProfile()).timezone, last.startedAt), t) : null;
      const st = await getProgramState();
      const back = daysOff != null ? returnFromBreak(st.level, daysOff) : null;
      return {
        answer: [
          "Missing workouts happens to everyone — especially with young kids and a full-time job. No guilt, and no 'make-up' sessions needed.",
          result.message,
          back && daysOff != null && daysOff >= 7 ? back.message + " This will be applied at your Sunday review." : "",
          "Next step: do the very next planned session, even if you take the short version.",
        ].filter(Boolean).join("\n\n"),
        data: { reschedule: result, daysSinceLastWorkout: daysOff },
        actions: [{ type: "open", href: "/training", label: "See this week" }],
      };
    }
    case "weight_plateau": {
      const lines = await plateauExplanation();
      const w = await weightOverview(60);
      return { answer: lines.join("\n\n"), data: { weight: w.summary, reasons: lines }, actions: [{ type: "open", href: "/progress", label: "See weight trend" }] };
    }
    case "progress": {
      const p = await progressOverview();
      const w = p.weight.summary;
      const lines = [...p.verdict];
      if (w.trendKg && p.lostKg != null && Math.abs(p.lostKg) > 0.2) lines.push(`Weight trend: ${p.lostKg > 0 ? "down" : "up"} ${(Math.abs(p.lostKg) * 2.2046).toFixed(1)} lb from your start. ${w.explanation}`);
      if (p.milestones.length) lines.push(`Milestones: ${p.milestones.slice(-3).map((m) => m.title).join(", ")}.`);
      return { answer: lines.join("\n\n"), data: { verdict: p.verdict, weekly: p.weekly.slice(-4), trends: p.trends.slice(0, 3), weight: w }, actions: [{ type: "open", href: "/progress", label: "Open Progress" }] };
    }
    case "today_plan": {
      const sessions = await Promise.all((await getPlanForDate(t)).map(sessionView));
      const meals = await todaysMeals(t);
      const lines = sessions.map((s) =>
        s.kind === "rest" ? `**Rest day.** ${s.rationale ?? ""}` : `**${s.title}** — ${s.detail.howHard}. ${s.class ? `Suggested class: "${s.class.title}"${s.class.instructor ? ` with ${s.class.instructor}` : ""} (${s.class.durationMin} min)${s.class.demo ? " [demo data]" : ""}.` : s.searchGuide ?? ""}`,
      );
      if (meals) lines.push(`Meals: ${meals.meals.filter((m) => m.meal !== "snack").map((m) => `${m.meal} — ${m.title}`).join("; ")}.`);
      return { answer: lines.join("\n\n"), data: { sessions: sessions.map((s) => ({ title: s.title, minutes: s.minutes, howHard: s.detail.howHard, class: s.class })), meals: meals?.meals ?? [] }, actions: [{ type: "open", href: "/today", label: "Open Today" }] };
    }
    case "log_food": {
      const p = previewText(message);
      if (p.items.length) actions.push({ type: "log_food", items: p.items, label: `Log ${p.items.length} item${p.items.length > 1 ? "s" : ""}` });
      const total = Math.round(p.items.reduce((a, i) => a + i.kcal, 0));
      return {
        answer: p.items.length
          ? `Here's my estimate: ${p.items.map((i) => `${i.description} (~${Math.round(i.kcal)} kcal, ${Math.round(i.proteinG)} g protein)`).join("; ")} — about ${total} kcal total. These are estimates${p.unmatched.length ? `; I couldn't identify "${p.unmatched.join('", "')}"` : ""}. Tap to log, or adjust in Nutrition.`
          : "I couldn't identify those foods. Try the Nutrition tab's search, or describe portions (e.g. '2 slices of pepperoni pizza').",
        data: { items: p.items, unmatched: p.unmatched },
        actions,
      };
    }
    case "remember": {
      if (!intent.memory) return { answer: "What should I remember?", data: {}, actions };
      const m = await addMemory(intent.memory, classifyMemory(intent.memory));
      return { answer: `Got it — I'll remember: "${m.content}". You can review or delete memories in Settings.`, data: { memory: m.content }, actions };
    }
    default:
      return { answer: "", data: {}, actions };
  }
}

async function contextSummary() {
  const t = await todayDate();
  const profile = await getProfile();
  const st = await getProgramState();
  const level = getLevel(st.level);
  const safety = await getSafetyStatus();
  const day = await daySummary(t);
  const perms = await getPermissions("llm");
  const memories = await listMemories();
  const decisions = await listDecisions(5);
  const ph = perms.shareHealthConditions ? await getPrivateHealth() : null;
  return {
    today: t,
    profile: { name: profile.name, age: profile.ageYears, experience: profile.experience, equipment: profile.equipment, household: profile.household, schedule: profile.schedule, allergensAvoided: profile.dietary.householdAllergens, dislikes: profile.dietary.dislikes },
    program: { level: level.level, phase: level.phaseName, focus: level.focus, programWeek: st.programWeek, safetyHold: safety.hold, intensityCap: safety.constraints.maxIntensity, avoidHeartRateTargets: safety.constraints.avoidHeartRateTargets, limitations: safety.constraints.limitations },
    nutritionToday: perms.shareNutritionSummaries ? { totals: day.totals, targets: day.targets ? { calories: day.targets.calories, proteinG: day.targets.proteinG, fiberG: day.targets.fiberG, sodiumMaxMg: day.targets.sodiumMaxMg } : null } : "not shared",
    healthNotes: ph ? { limitations: ph.data.exerciseLimitations, conditionsSummary: ph.data.medicalHistory.slice(0, 400) } : "not shared",
    memories: memories.slice(0, 20).map((m) => `${m.kind}: ${m.content}`),
    recentDecisions: decisions.map((d) => d.title),
    // What the coach has noticed (D-064): titles and counts only, under the training-summary permission.
    noticed: perms.shareTrainingSummaries ? (await currentPatterns(t)).map((p) => `${p.title} (${p.basis}; a pattern, not a cause)`) : "not shared",
  };
}

/** Remove any URL the deterministic layer didn't provide (prevents invented class links). */
function stripUnknownUrls(text: string, allowed: Set<string>) {
  return text.replace(/https?:\/\/[^\s)\]]+/g, (u) => (allowed.has(u) ? u : "[link removed]"));
}

export async function chat(message: string): Promise<CoachReply> {
  const db = getDb();
  const msg = message.trim().slice(0, 2000);
  await db.insert(schema.coachMessages).values({ role: "user", content: msg });

  // 1. Safety screen — deterministic, before anything else. The LLM is never consulted here.
  const safety = assessText(msg);
  if (safety.holdExercise) {
    if (safety.severity === "emergency" || safety.severity === "urgent") await setSymptomHold(await todayDate(), safety.message, safety.matched);
    const reply: CoachReply = { text: safety.message, intent: "safety", source: "safety", actions: [] };
    await db.insert(schema.coachMessages).values({ role: "assistant", content: reply.text, meta: { intent: "safety", source: "safety", matched: safety.matched } });
    return reply;
  }

  // 2. Intent → deterministic facts.
  const intent = detectIntent(msg);
  const facts = await factsFor(intent, msg);
  const profile = await getProfile();
  const st = await getProgramState();
  const guard = { excludedAllergens: profile.dietary.householdAllergens, allowHardEfforts: getLevel(st.level).phase >= 4 };

  // 3. Optional LLM for natural conversation, grounded on the facts.
  const llm = getLlm();
  const perms = await getPermissions("llm");
  let reply: CoachReply;
  if (llm && perms.coachChat && intent.intent !== "remember") {
    try {
      const history = (await db.select().from(schema.coachMessages).orderBy(desc(schema.coachMessages.createdAt)).limit(13)).reverse().slice(0, -1);
      const ctx = await contextSummary();
      const todaySessions = await Promise.all((await getPlanForDate(ctx.today)).map(sessionView));
      const allowedUrls = new Set(todaySessions.map((s) => s.class?.url).filter((u): u is string => Boolean(u)));
      const system = `${COACH_RULES}\n\nContext (JSON):\n${JSON.stringify({ ...ctx, todaySessions: todaySessions.map((s) => ({ title: s.title, minutes: s.minutes, intensity: s.intensity, howHard: s.detail.howHard, class: s.class, searchGuide: s.searchGuide })) })}\n\nDeterministic facts for this question (source of truth; intent=${intent.intent}):\n${JSON.stringify({ draftAnswer: facts.answer, ...facts.data })}\n\nIf the draft answer is non-empty, keep its substance and numbers; you may make it more conversational. Keep replies under 180 words. Use simple markdown.`;
      const text = await llm.chat({
        system,
        messages: [...history.map((h) => ({ role: h.role, content: h.content })), { role: "user" as const, content: msg }],
        maxTokens: 4000,
      });
      const g = applyGuardrails(stripUnknownUrls(text, allowedUrls), guard);
      reply = g.blocked ? { text: facts.answer || g.text, intent: intent.intent, source: "rules", actions: facts.actions, violations: g.violations } : { text: g.text, intent: intent.intent, source: "llm", actions: facts.actions, violations: g.violations };
    } catch (e) {
      reply = { text: facts.answer || fallbackGeneral(), intent: intent.intent, source: "rules", actions: facts.actions, violations: [`llm_error:${(e as Error).message.slice(0, 80)}`] };
    }
  } else {
    reply = { text: facts.answer || fallbackGeneral(), intent: intent.intent, source: "rules", actions: facts.actions };
  }
  // Deterministic answers pass the same guardrails.
  if (reply.source === "rules") reply.text = applyGuardrails(reply.text, guard).text;

  await db.insert(schema.coachMessages).values({ role: "assistant", content: reply.text, meta: { intent: reply.intent, source: reply.source, actions: reply.actions, violations: reply.violations ?? [] } });
  return reply;
}

function fallbackGeneral() {
  return [
    "I can help with things like:",
    "- \"I only have 15 minutes\"",
    "- \"My legs are sore\"",
    "- \"What is resistance?\"",
    "- \"Can I have pizza tonight?\"",
    "- \"I'm going to a restaurant\"",
    "- \"I missed 3 workouts\"",
    "- \"Why isn't my weight going down?\"",
    "- \"Am I getting in better shape?\"",
    "- \"I had two slices of pizza and a glass of milk\" (logs food)",
    "- \"Remember that I don't like mushrooms\"",
    "",
    "For open-ended conversation, an AI provider can be configured in the server settings (see README).",
  ].join("\n");
}

export async function history(limit = 50) {
  const rows = await getDb().select().from(schema.coachMessages).orderBy(desc(schema.coachMessages.createdAt)).limit(limit);
  return rows.reverse();
}

export async function clearHistory() {
  await getDb().delete(schema.coachMessages);
}

