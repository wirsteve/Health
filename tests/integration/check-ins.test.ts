import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

/** A Date that is `hm` local time today in the profile's time zone. */
async function localToday(hm: string) {
  const { today, getProfile } = await import("@/server/services/profile");
  const t = await today();
  const tz = (await getProfile()).timezone;
  const local = new Date(`${t}T${hm}:00`);
  const offset = new Date(local.toLocaleString("en-US", { timeZone: tz })).getTime() - local.getTime();
  return { t, at: new Date(local.getTime() - offset) };
}

describe("the coach checks in on its own", () => {
  it("the evening wrap-up is made and sent once, however many things wake the coach", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { updateProfile } = await import("@/server/services/profile");
    const { dueBriefings, getBriefing } = await import("@/server/services/briefings");
    await updateProfile({ onboardingCompletedAt: new Date() });
    const { t, at } = await localToday("21:00");
    const [a, b] = await Promise.all([dueBriefings(at), dueBriefings(at)]);
    expect([...a, ...b].filter((k) => k === "evening")).toHaveLength(1);
    expect(await dueBriefings(at)).not.toContain("evening");
    const ev = (await getBriefing(t, "evening")) as { lines: string[]; message: { title: string } };
    expect(ev.lines.length).toBeGreaterThan(0);
    const sent = await getDb().select().from(schema.notifications).where(eq(schema.notifications.kind, "evening"));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.title).toBe(ev.message.title);
    expect(await getDb().select().from(schema.appSettings).where(like(schema.appSettings.key, `ran:evening:${t}`))).toHaveLength(1);
  });

  it("a workout that just arrived gets a note; months of history don't", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { ingestJson } = await import("@/server/services/health-import");
    const { noteNewWorkouts, getBriefing } = await import("@/server/services/briefings");
    const { t } = await localToday("12:00");
    const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19) + " +0000";
    const justNow = new Date(Date.now() - 40 * 60 * 1000);
    const r = await ingestJson({
      data: {
        workouts: [
          { id: "old-1", name: "Walking", start: "2026-06-01 12:00:00 +0000", duration: 1800, source: { name: "Apple Watch" } },
          { id: "new-1", name: "Walking", start: fmt(justNow), duration: 1200, source: { name: "Apple Watch" } },
        ],
      },
    }, t);
    expect(r.newWorkoutIds).toHaveLength(2);
    expect(await noteNewWorkouts(r.newWorkoutIds)).toBe(1);
    const sent = await getDb().select().from(schema.notifications).where(eq(schema.notifications.kind, "post_workout"));
    expect(sent).toHaveLength(1);
    const day = justNow.toLocaleDateString("en-CA", { timeZone: (await import("@/server/services/profile").then((m) => m.getProfile())).timezone });
    const note = (await getBriefing(day, "post_workout")) as { lines: string[] } | null;
    expect(note?.lines.join(" ")).toMatch(/20 min/);
  });
});
