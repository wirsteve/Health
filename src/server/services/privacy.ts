import { getDb, schema } from "@/db/client";
import { getPrivateHealth } from "./profile";
import { audit } from "./audit";
import { listLabs } from "./labs";

/** Full export of everything the app stores about the user (credentials excluded). */
export async function exportAll() {
  const db = getDb();
  const [profile, weights, checkins, metrics, program, planned, moveFeedback, setLogs, obstacles, workouts, targets, foods, foodLogs, favorites, water, recipes, mealPlans, pantry, grocery, coach, memories, decisions, briefings, notifications, integrations] = await Promise.all([
    db.select().from(schema.profile),
    db.select().from(schema.weightEntries),
    db.select().from(schema.checkins),
    db.select().from(schema.healthMetrics),
    db.select().from(schema.programState),
    db.select().from(schema.plannedWorkouts),
    db.select().from(schema.moveFeedback),
    db.select().from(schema.setLogs),
    db.select().from(schema.obstacles),
    db.select().from(schema.workouts),
    db.select().from(schema.nutritionTargets),
    db.select().from(schema.foods),
    db.select().from(schema.foodLogs),
    db.select().from(schema.favoriteMeals),
    db.select().from(schema.waterLogs),
    db.select().from(schema.recipes),
    db.select().from(schema.mealPlans),
    db.select().from(schema.pantryItems),
    db.select().from(schema.groceryLists),
    db.select().from(schema.coachMessages),
    db.select().from(schema.memories),
    db.select().from(schema.decisions),
    db.select().from(schema.briefings),
    db.select().from(schema.notifications),
    db.select({ id: schema.integrations.id, enabled: schema.integrations.enabled, permissions: schema.integrations.permissions, status: schema.integrations.status, lastSyncAt: schema.integrations.lastSyncAt }).from(schema.integrations),
  ]);
  const privateHealth = await getPrivateHealth();
  const labResults = await listLabs();
  await audit("privacy.export", {});
  return {
    exportedAt: new Date().toISOString(),
    format: "coach-export-v1",
    note: "Contains personal health information. Store it somewhere private. Integration credentials are never exported.",
    profile: profile[0] ?? null,
    privateHealth,
    labResults,
    weights,
    checkins,
    healthMetrics: metrics,
    program: program[0] ?? null,
    plannedWorkouts: planned,
    moveFeedback,
    setLogs,
    obstacles,
    workouts,
    nutritionTargets: targets,
    foods,
    foodLogs,
    favoriteMeals: favorites,
    waterLogs: water,
    recipes: recipes.filter((r) => r.source !== "builtin"),
    mealPlans,
    pantry,
    groceryLists: grocery,
    coachMessages: coach,
    memories,
    decisions,
    briefings,
    notifications,
    integrations,
  };
}

export type DeleteScope = "everything" | "health" | "nutrition" | "training" | "coach" | "integrations";

/** Permanent deletion. `everything` resets the app to a fresh install (the passphrase stays in .env). */
export async function deleteData(scope: DeleteScope) {
  const db = getDb();
  await db.transaction(async (tx) => {
    const del = async (t: Parameters<typeof tx.delete>[0]) => {
      await tx.delete(t);
    };
    if (scope === "health" || scope === "everything") {
      await del(schema.privateHealth);
      await del(schema.labResults);
      await del(schema.checkins);
      await del(schema.healthMetrics);
      await del(schema.weightEntries);
    }
    if (scope === "nutrition" || scope === "everything") {
      await del(schema.foodLogs);
      await del(schema.favoriteMeals);
      await del(schema.waterLogs);
      await del(schema.foods);
      await del(schema.nutritionTargets);
      await del(schema.mealPlans);
      await del(schema.groceryLists);
      await del(schema.pantryItems);
    }
    if (scope === "training" || scope === "everything") {
      await del(schema.moveFeedback);
      await del(schema.setLogs);
      await del(schema.obstacles);
      await del(schema.plannedWorkouts);
      await del(schema.workouts);
      await del(schema.programState);
      await del(schema.pelotonClasses);
    }
    if (scope === "coach" || scope === "everything") {
      await del(schema.coachMessages);
      await del(schema.memories);
      await del(schema.briefings);
      await del(schema.notifications);
    }
    if (scope === "integrations" || scope === "everything") {
      await del(schema.connectorGrants);
      await del(schema.integrations);
      await del(schema.pushSubscriptions);
    }
    if (scope === "everything") {
      await del(schema.decisions);
      await del(schema.recipes);
      await del(schema.profile);
      await del(schema.auditLog);
    }
  });
  if (scope !== "everything") await audit("privacy.delete", { scope });
  return { deleted: scope };
}
