import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { swapToShort, skipPlanned, rescheduleWeek, regenerateWeek, clearSymptomHold } from "@/server/services/training";
import { getDb, schema } from "@/db/client";
import { eq } from "drizzle-orm";
import { routinesFor } from "@/core/training/routines";
import { getProgramState } from "@/server/services/training";
import { getLevel } from "@/core/training/levels";
import { today } from "@/server/services/profile";
import { weekStart } from "@/core/dates";
import { logDecision } from "@/server/services/decisions";
import { startFresh } from "@/server/services/fresh-start";

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("swap_short"), plannedId: z.number().int(), minutes: z.number().int().min(5).max(60) }),
  z.object({ action: z.literal("swap_mobility"), plannedId: z.number().int() }),
  z.object({ action: z.literal("skip"), plannedId: z.number().int(), reason: z.string().max(200).optional() }),
  z.object({ action: z.literal("reschedule") }),
  z.object({ action: z.literal("regenerate") }),
  z.object({ action: z.literal("clear_hold"), symptomsResolved: z.boolean(), sawClinicianOrNotNeeded: z.boolean() }),
  // The confirmation is typed by the person, so a stray request can't restart the program.
  z.object({ action: z.literal("fresh_start"), confirm: z.literal("start fresh") }),
]);

export const POST = route(async (req) => {
  const a = await body(req, Action);
  switch (a.action) {
    case "swap_short":
      return swapToShort(a.plannedId, a.minutes);
    case "swap_mobility": {
      const st = await getProgramState();
      const r = routinesFor("mobility", Math.min(getLevel(st.level).strength.routineLevel, 6))[0];
      const [row] = await getDb().select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, a.plannedId));
      if (!row) throw new HttpError(404, "Workout not found");
      await getDb()
        .update(schema.plannedWorkouts)
        .set({ kind: "mobility", title: r ? r.title : "Easy mobility", targetMinutes: r?.minutes ?? 15, intensity: "recovery", rpeTarget: "2–3", classSearch: { discipline: "stretching", durationMin: 10, classTypes: [], excludedClassTypes: [], maxDifficulty: 5 }, detail: { ...(row.detail as Record<string, unknown>), routineKind: "mobility", routineKey: r?.key, originalTitle: row.title, swapNote: "Swapped for recovery" }, updatedAt: new Date() })
        .where(eq(schema.plannedWorkouts.id, a.plannedId));
      await logDecision({ date: row.date, domain: "training", title: "Swapped for an easy mobility session", rationale: `"${row.title}" replaced because of soreness/fatigue.`, createdBy: "user" });
      return { ok: true };
    }
    case "skip":
      return skipPlanned(a.plannedId, a.reason);
    case "reschedule":
      return rescheduleWeek();
    case "regenerate":
      return regenerateWeek(weekStart(await today()), "Plan rebuilt on request");
    case "clear_hold":
      return clearSymptomHold(a);
    case "fresh_start":
      return startFresh();
  }
});
