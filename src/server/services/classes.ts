import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { recommendClasses, type CatalogClass, type ClassHistoryItem, type Recommendation } from "@/core/training/classes";
import type { ClassSearch } from "@/core/training/program";
import { getProfile } from "./profile";

/** Peloton discipline names used by the catalog cache. Walking classes are listed under "walking". */
export async function getCatalog(discipline: string): Promise<CatalogClass[]> {
  const rows = await getDb().select().from(schema.pelotonClasses).where(eq(schema.pelotonClasses.discipline, discipline));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    instructorId: r.instructorId,
    instructorName: r.instructorName,
    durationSec: r.durationSec,
    discipline: r.discipline,
    difficultyEstimate: r.difficultyEstimate,
    difficultyRating: r.difficultyRating,
    classTypes: r.classTypes,
    description: r.description,
    isExplicit: r.isExplicit,
    url: r.url,
    originalAirTime: r.originalAirTime,
    source: r.source,
  }));
}

export async function catalogStats() {
  const rows = await getDb().select({ d: schema.pelotonClasses.discipline, f: schema.pelotonClasses.fetchedAt, s: schema.pelotonClasses.source }).from(schema.pelotonClasses);
  const byDiscipline: Record<string, number> = {};
  let newest: Date | null = null;
  const sources = new Set<string>();
  for (const r of rows) {
    byDiscipline[r.d] = (byDiscipline[r.d] ?? 0) + 1;
    if (!newest || r.f > newest) newest = r.f;
    sources.add(r.s);
  }
  return { total: rows.length, byDiscipline, lastFetchedAt: newest, sources: [...sources] };
}

async function classHistory(): Promise<ClassHistoryItem[]> {
  const since = new Date(Date.now() - 120 * 86_400_000);
  const rows = await getDb()
    .select({ classId: schema.workouts.classId, instructor: schema.workouts.instructor, rpe: schema.workouts.rpe, startedAt: schema.workouts.startedAt })
    .from(schema.workouts)
    .where(and(gte(schema.workouts.startedAt, since), isNotNull(schema.workouts.startedAt)))
    .orderBy(desc(schema.workouts.startedAt));
  return rows.map((r) => ({ classId: r.classId, instructor: r.instructor, rpe: r.rpe, daysAgo: Math.floor((Date.now() - r.startedAt.getTime()) / 86_400_000) }));
}

/**
 * Recommend real classes for a planned session. Only classes present in the cached catalog
 * (fetched from Peloton) can be returned; otherwise `verified: false` with search guidance.
 */
export async function recommendForSearch(search: ClassSearch, n = 3): Promise<Recommendation> {
  const profile = await getProfile();
  const catalog = await getCatalog(search.discipline);
  const history = await classHistory();
  return recommendClasses(
    search,
    catalog,
    {
      favoriteInstructors: profile.trainingPrefs.favoriteInstructors,
      dislikedInstructors: profile.trainingPrefs.dislikedInstructors,
      musicGenres: profile.trainingPrefs.musicGenres,
      explicitOk: profile.trainingPrefs.explicitOk,
    },
    history,
    n,
  );
}

export async function getClassById(id: string) {
  const rows = await getDb().select().from(schema.pelotonClasses).where(eq(schema.pelotonClasses.id, id));
  return rows[0] ?? null;
}
