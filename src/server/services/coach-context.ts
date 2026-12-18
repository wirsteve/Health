/** Only explicitly selected fields may leave the server. Never pass a whole briefing,
 * history, free-form memory, or local draft through this boundary. */
export interface CoachContext {
  training?: { level?: number; sessions?: string; minutes?: string; workouts?: { kind: string; minutes: number }[] };
  nutrition?: { calories?: number; proteinG?: number; loggedKcal?: number; foodDaysLogged?: number };
  health?: { limitations: string; conditions: string };
}

export function sharedContext(p: Record<string, boolean>, input: CoachContext) {
  if (!p.coachChat) return {};
  const { training: t, nutrition: n, health: h } = input;
  return {
    training: p.shareTrainingSummaries && t ? {
      level: t.level, sessions: t.sessions, minutes: t.minutes,
      workouts: t.workouts?.map(({ kind, minutes }) => ({ kind, minutes })),
    } : undefined,
    nutrition: p.shareNutritionSummaries && n ? {
      calories: n.calories, proteinG: n.proteinG, loggedKcal: n.loggedKcal, foodDaysLogged: n.foodDaysLogged,
    } : undefined,
    health: p.shareHealthConditions && h ? { limitations: h.limitations, conditions: h.conditions } : undefined,
  };
}
