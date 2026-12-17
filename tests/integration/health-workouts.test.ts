import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("workouts from Apple Health (hosted)", () => {
  it("ticks off the planned ride, doesn't double count a resend, and a later Peloton sync upgrades the row in place", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { eq } = await import("drizzle-orm");
    const { ingestJson } = await import("@/server/services/health-import");
    const { upsertWorkouts } = await import("@/server/services/peloton");
    const { today } = await import("@/server/services/profile");
    const db = getDb();
    const t = await today();
    const [ride] = await db.insert(schema.plannedWorkouts).values({ date: t, kind: "ride", title: "Easy ride", targetMinutes: 20, intensity: "easy", rpeTarget: "3–4" }).returning();

    // Noon UTC on the planned day, so the date is the same in any US time zone.
    const start = `${t} 12:00:00 +0000`;
    const payload = {
      data: {
        workouts: [{ id: "w-1", name: "Indoor Cycling", start, end: `${t} 12:20:00 +0000`, duration: 1200, source: { name: "Peloton" }, activeEnergyBurned: { qty: 180, units: "kcal" } }],
      },
    };
    const first = await ingestJson(payload, t);
    expect(first.workouts).toBe(1);
    expect((await ingestJson(payload, t)).workouts).toBe(0);

    const rows = await db.select().from(schema.workouts);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "apple_health", discipline: "cycling", durationSec: 1200, caloriesEst: 180, plannedWorkoutId: ride!.id });
    const [planned] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, ride!.id));
    expect(planned).toMatchObject({ status: "completed", completedWorkoutId: rows[0]!.id });

    const ids = await upsertWorkouts(
      [
        {
          externalId: "pel-1",
          startedAt: new Date(`${t}T12:01:00Z`),
          durationSec: 1200,
          discipline: "cycling",
          title: "20 min Low Impact Ride",
          instructor: "Instructor",
          classId: "c1",
          classDurationSec: 1200,
          difficulty: 5.1,
          classTypes: ["Low Impact"],
          totalOutputKj: 120,
          avgOutputW: 100,
          avgCadence: 80,
          avgResistance: 30,
          avgHr: 125,
          maxHr: 140,
          distanceKm: 8,
          caloriesEst: 190,
          metrics: {},
        },
      ],
      "peloton",
    );
    expect(ids).toEqual([rows[0]!.id]);
    const after = await db.select().from(schema.workouts);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: rows[0]!.id, source: "peloton", externalId: "pel-1", totalOutputKj: 120, plannedWorkoutId: ride!.id });
  });

  it("leaves Peloton rides to the Peloton sync while that connection is on", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { ingestJson } = await import("@/server/services/health-import");
    const { upsertIntegration } = await import("@/server/services/integrations");
    await upsertIntegration("peloton", { enabled: true, status: "connected" });
    const r = await ingestJson({ data: { workouts: [{ id: "w-2", name: "Indoor Cycling", start: "2026-12-01 12:00:00 +0000", duration: 900, source: { name: "Peloton" } }, { id: "w-3", name: "Walking", start: "2026-12-01 18:00:00 +0000", duration: 1800, source: { name: "Apple Watch" } }] } }, "2026-12-15");
    expect(r.workouts).toBe(1);
    const walks = (await getDb().select().from(schema.workouts)).filter((w) => w.discipline === "walking");
    expect(walks).toHaveLength(1);
  });

  it("keeps Peloton rides from Apple Health when the Peloton sign-in has lapsed", async () => {
    const { ingestJson } = await import("@/server/services/health-import");
    const { upsertIntegration } = await import("@/server/services/integrations");
    await upsertIntegration("peloton", { enabled: true, status: "reauth_required" });
    const r = await ingestJson({ data: { workouts: [{ id: "w-4", name: "Indoor Cycling", start: "2026-12-03 12:00:00 +0000", duration: 1200, source: { name: "Peloton" } }] } }, "2026-12-15");
    expect(r.workouts).toBe(1);
  });
});
