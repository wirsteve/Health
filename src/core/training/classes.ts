/**
 * Peloton class recommendation engine.
 * HARD RULE: only classes that exist in the cached catalog (fetched from the real
 * Peloton API) are ever recommended by title. If there's no verified match, we return
 * search instructions instead — never a made-up class.
 */
import type { ClassSearch } from "./program";

export interface CatalogClass {
  id: string;
  title: string;
  instructorId?: string | null;
  instructorName?: string | null;
  durationSec: number;
  discipline: string;
  difficultyEstimate?: number | null;
  difficultyRating?: number | null;
  classTypes: string[];
  description?: string | null;
  isExplicit?: boolean;
  url: string;
  originalAirTime?: string | Date | null;
  /** "peloton_api" for a class Peloton listed; anything else is demo data and never shown as real. */
  source?: string;
}

export interface ClassHistoryItem {
  classId: string | null;
  instructor: string | null;
  rpe: number | null;
  daysAgo: number;
}

export interface ClassPrefs {
  favoriteInstructors: string[];
  dislikedInstructors: string[];
  musicGenres: string[];
  explicitOk: boolean;
}

export interface ScoredClass {
  cls: CatalogClass;
  score: number;
  reasons: string[];
}

export interface Recommendation {
  verified: boolean;
  primary: ScoredClass | null;
  alternatives: ScoredClass[];
  /** Always provided — how to find a suitable class manually in the Peloton app. */
  searchGuide: string;
}

const PELOTON_CATEGORY: Record<string, string> = {
  cycling: "cycling",
  strength: "strength",
  stretching: "stretching",
  yoga: "yoga",
  meditation: "meditation",
  walking: "running",
  running: "running",
  cardio: "cardio",
};

export function pelotonClassUrl(discipline: string, rideId: string): string {
  const cat = PELOTON_CATEGORY[discipline] ?? "cycling";
  return `https://members.onepeloton.com/classes/${cat}?modal=classDetailsModal&classId=${encodeURIComponent(rideId)}`;
}

export function searchGuide(search: ClassSearch): string {
  const cat = { cycling: "Cycling", strength: "Strength", stretching: "Stretching", yoga: "Yoga", walking: "Walking", meditation: "Meditation", cardio: "Cardio" }[search.discipline];
  const types = search.classTypes.slice(0, 2).join(" or ");
  return `In the Peloton app: Classes → ${cat} → Filter: Duration ${search.durationMin} min${types ? `, Class Type ${types}` : ""}${search.noEquipment ? ", Equipment: No Equipment" : ""} → sort by Popular.${search.hint ? ` ${search.hint}` : ""}${search.maxDifficulty >= 10 ? "" : ` Pick one whose difficulty is ${search.maxDifficulty <= 7 ? "beginner/intermediate (about 7 or lower)" : `about ${search.maxDifficulty.toFixed(1)} or lower`}.`}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function scoreClass(cls: CatalogClass, search: ClassSearch, prefs: ClassPrefs, history: ClassHistoryItem[]): ScoredClass | null {
  if (norm(cls.discipline) !== norm(search.discipline === "walking" ? "walking" : search.discipline)) return null;
  const minutes = cls.durationSec / 60;
  if (Math.abs(minutes - search.durationMin) > 5) return null;
  if (cls.difficultyEstimate != null && cls.difficultyEstimate > search.maxDifficulty) return null;
  const typesNorm = cls.classTypes.map(norm);
  if (search.excludedClassTypes.some((t) => typesNorm.includes(norm(t)))) return null;
  if (/\b(ftp test|tabata|hiit|max)\b/i.test(cls.title) && search.maxDifficulty < 8.5) return null;
  if (!prefs.explicitOk && cls.isExplicit) return null;
  const instr = cls.instructorName ?? "";
  if (prefs.dislikedInstructors.some((d) => norm(d) === norm(instr))) return null;
  if (search.noEquipment && !/bodyweight|no equipment|core|beginner/i.test(`${cls.title} ${cls.classTypes.join(" ")}`)) return null;

  let score = 50;
  const reasons: string[] = [];
  const typeIdx = search.classTypes.findIndex((t) => typesNorm.includes(norm(t)) || norm(cls.title).includes(norm(t)));
  if (typeIdx >= 0) {
    score += 15 - typeIdx * 3;
    reasons.push(`${search.classTypes[typeIdx]} class`);
  }
  score -= Math.abs(minutes - search.durationMin) * 4;
  if (cls.difficultyEstimate != null) {
    // Prefer classes comfortably under the ceiling.
    const target = search.maxDifficulty - 1;
    score -= Math.abs(cls.difficultyEstimate - target) * 4;
    reasons.push(`difficulty ${cls.difficultyEstimate.toFixed(1)}`);
  }
  if (prefs.favoriteInstructors.some((f) => norm(f) === norm(instr))) {
    score += 12;
    reasons.push(`with ${instr}, one of your favorites`);
  }
  if (prefs.musicGenres.some((g) => norm(cls.title).includes(norm(g)) || typesNorm.includes(norm(g)))) {
    score += 8;
    reasons.push("music you like");
  }
  const taken = history.filter((h) => h.classId === cls.id);
  if (taken.length) {
    const recent = Math.min(...taken.map((t) => t.daysAgo));
    if (recent < 21) score -= 25;
    const lastRpe = taken[0]?.rpe ?? null;
    if (lastRpe !== null && lastRpe <= 6 && recent >= 21) {
      score += 5;
      reasons.push("you did this one before and it felt manageable");
    }
  }
  const instrHist = history.filter((h) => h.instructor && norm(h.instructor) === norm(instr) && h.rpe !== null);
  if (instrHist.length >= 2) {
    const avg = instrHist.reduce((a, h) => a + (h.rpe ?? 0), 0) / instrHist.length;
    if (avg <= 6) score += 4;
    if (avg >= 8) score -= 6;
  }
  return { cls, score, reasons };
}

export function recommendClasses(search: ClassSearch, catalog: CatalogClass[], prefs: ClassPrefs, history: ClassHistoryItem[], n = 3): Recommendation {
  const scored = catalog
    .map((c) => scoreClass(c, search, prefs, history))
    .filter((x): x is ScoredClass => x !== null)
    .sort((a, b) => b.score - a.score || a.cls.title.localeCompare(b.cls.title));
  // Diversity: avoid recommending the same instructor three times.
  const picked: ScoredClass[] = [];
  for (const s of scored) {
    if (picked.length >= n) break;
    if (picked.filter((p) => p.cls.instructorName === s.cls.instructorName).length >= 2) continue;
    picked.push(s);
  }
  return { verified: picked.length > 0, primary: picked[0] ?? null, alternatives: picked.slice(1), searchGuide: searchGuide(search) };
}
