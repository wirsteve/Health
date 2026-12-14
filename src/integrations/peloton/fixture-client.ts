/**
 * Synthetic Peloton adapter for demos and e2e tests (no credentials, no network).
 * All classes, instructors and workouts are fictional and clearly labelled "[DEMO]".
 */
import { pelotonClassUrl } from "@/core/training/classes";
import catalogJson from "../../../tests/fixtures/peloton/demo-catalog.json";
import { PelotonError, type BrowseQuery, type PelotonClassRecord, type PelotonClient, type PelotonTokens, type PelotonWorkoutRecord } from "../types";

interface DemoClass {
  id: string;
  title: string;
  instructorId: string | null;
  instructorName: string | null;
  durationSec: number;
  discipline: string;
  difficultyEstimate: number | null;
  difficultyRating: number | null;
  classTypes: string[];
  description: string | null;
  imageUrl: string | null;
  originalAirTime: string | null;
  isExplicit: boolean;
  popularity: number;
  rating: number;
}

const CATALOG: DemoClass[] = (catalogJson as { classes: DemoClass[] }).classes;
const DAY_MS = 86_400_000;
export const DEMO_USER_ID = "demo-user-0000000000000000000001";
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

interface DemoWorkoutSpec {
  daysAgo: number;
  /** minutes after 00:00 UTC of that day */
  minuteOfDay: number;
  /** demo catalog title, or null for Just Ride */
  classTitle: string | null;
  discipline: string;
  durationMin: number;
  avgW?: number;
  avgHr: number;
}

// Deterministic beginner history over the last 3 weeks (newest last here; returned newest first).
const DEMO_WORKOUTS: DemoWorkoutSpec[] = [
  { daysAgo: 20, minuteOfDay: 11 * 60 + 30, classTitle: "[DEMO] 20 min Low Impact Ride", discipline: "cycling", durationMin: 20, avgW: 84, avgHr: 128 },
  { daysAgo: 19, minuteOfDay: 23 * 60 + 15, classTitle: "[DEMO] 10 min Full Body Stretch", discipline: "stretching", durationMin: 10, avgHr: 96 },
  { daysAgo: 17, minuteOfDay: 11 * 60 + 45, classTitle: "[DEMO] 15 min Beginner Ride", discipline: "cycling", durationMin: 15, avgW: 88, avgHr: 131 },
  { daysAgo: 16, minuteOfDay: 12 * 60, classTitle: "[DEMO] 10 min Bodyweight Strength", discipline: "strength", durationMin: 10, avgHr: 118 },
  { daysAgo: 14, minuteOfDay: 11 * 60 + 20, classTitle: "[DEMO] 20 min Low Impact Ride", discipline: "cycling", durationMin: 20, avgW: 93, avgHr: 133 },
  { daysAgo: 12, minuteOfDay: 22 * 60 + 40, classTitle: null, discipline: "cycling", durationMin: 25, avgW: 90, avgHr: 126 },
  { daysAgo: 10, minuteOfDay: 11 * 60 + 35, classTitle: "[DEMO] 15 min Recovery Ride", discipline: "cycling", durationMin: 15, avgW: 81, avgHr: 121 },
  { daysAgo: 9, minuteOfDay: 12 * 60 + 10, classTitle: "[DEMO] 10 min Core Strength", discipline: "strength", durationMin: 10, avgHr: 122 },
  { daysAgo: 7, minuteOfDay: 11 * 60 + 25, classTitle: "[DEMO] 30 min Low Impact Ride", discipline: "cycling", durationMin: 30, avgW: 102, avgHr: 136 },
  { daysAgo: 5, minuteOfDay: 23 * 60, classTitle: "[DEMO] 5 min Post-Ride Lower Body Stretch", discipline: "stretching", durationMin: 5, avgHr: 98 },
  { daysAgo: 3, minuteOfDay: 11 * 60 + 40, classTitle: "[DEMO] 20 min Pop Music Ride", discipline: "cycling", durationMin: 20, avgW: 118, avgHr: 144 },
  { daysAgo: 1, minuteOfDay: 11 * 60 + 30, classTitle: "[DEMO] 20 min Low Impact Ride", discipline: "cycling", durationMin: 20, avgW: 112, avgHr: 139 },
];

function toClassRecord(c: DemoClass): PelotonClassRecord {
  return {
    id: c.id,
    title: c.title,
    instructorId: c.instructorId,
    instructorName: c.instructorName,
    durationSec: c.durationSec,
    discipline: c.discipline,
    difficultyEstimate: c.difficultyEstimate,
    difficultyRating: c.difficultyRating,
    classTypes: [...c.classTypes],
    description: c.description,
    imageUrl: c.imageUrl,
    originalAirTime: c.originalAirTime ? new Date(c.originalAirTime) : null,
    isExplicit: c.isExplicit,
    url: pelotonClassUrl(c.discipline, c.id),
    joinToken: null,
  };
}

export class FixturePelotonClient implements PelotonClient {
  readonly mode = "fixture" as const;
  private readonly now: () => number;

  constructor(opts: { now?: () => number } = {}) {
    this.now = opts.now ?? Date.now;
  }

  private issueTokens(previous?: PelotonTokens): PelotonTokens {
    return {
      accessToken: `demo-access-${this.now()}`,
      refreshToken: previous?.refreshToken ?? "demo-refresh-token",
      expiresAt: this.now() + 2 * DAY_MS,
      userId: DEMO_USER_ID,
    };
  }

  async login(usernameOrEmail: string, password: string): Promise<PelotonTokens> {
    if (!usernameOrEmail.trim() || password === "wrong") {
      throw new PelotonError("Peloton rejected the username/password (or the saved session)", "invalid_credentials", 403);
    }
    return this.issueTokens();
  }

  async refresh(tokens: PelotonTokens): Promise<PelotonTokens> {
    if (!tokens.refreshToken) throw new PelotonError("No Peloton refresh token saved; please reconnect", "unauthorized");
    return this.issueTokens(tokens);
  }

  async getMe(_tokens: PelotonTokens) {
    return { id: DEMO_USER_ID, username: "demo_rider", ftp: null, estimatedFtp: 118 };
  }

  async listWorkouts(_tokens: PelotonTokens, opts: { since?: Date; limit?: number }): Promise<PelotonWorkoutRecord[]> {
    const limit = opts.limit ?? 20;
    const sinceMs = opts.since?.getTime();
    return this.demoWorkouts()
      .filter((w) => sinceMs === undefined || w.startedAt.getTime() >= sinceMs)
      .slice(0, limit);
  }

  /** Newest first, all strictly before `now`. */
  private demoWorkouts(): PelotonWorkoutRecord[] {
    const now = this.now();
    const today = Math.floor(now / DAY_MS) * DAY_MS;
    return DEMO_WORKOUTS.map((s, idx) => {
      let start = today - s.daysAgo * DAY_MS + s.minuteOfDay * 60_000;
      if (start + s.durationMin * 60_000 > now) start = now - s.daysAgo * DAY_MS - s.durationMin * 60_000 - 3_600_000;
      const cls = s.classTitle ? CATALOG.find((c) => c.title === s.classTitle) : undefined;
      const durationSec = s.durationMin * 60;
      const isRide = s.discipline === "cycling" && s.avgW !== undefined;
      const kj = isRide ? Math.round((s.avgW! * durationSec) / 100) / 10 : null;
      const speedKmh = isRide ? 22 + (s.avgW! - 80) * 0.12 : null;
      const calories = isRide ? Math.round(kj! * 1.05) : Math.round((s.durationMin * (s.discipline === "strength" ? 5.5 : 2.5)));
      const zone2Share = s.avgHr >= 135 ? 0.45 : 0.25;
      const zone3Share = s.avgHr >= 140 ? 0.25 : s.avgHr >= 130 ? 0.1 : 0;
      const z3 = Math.round(durationSec * zone3Share);
      const z2 = Math.round(durationSec * zone2Share);
      const z1 = durationSec - z2 - z3;
      return {
        externalId: `demo-w-${String(idx + 1).padStart(4, "0")}`,
        startedAt: new Date(start),
        durationSec,
        discipline: s.discipline,
        title: cls ? cls.title : "Just Ride",
        instructor: cls?.instructorName ?? null,
        classId: cls?.id ?? null,
        classDurationSec: cls?.durationSec ?? null,
        difficulty: cls?.difficultyEstimate ?? null,
        classTypes: cls ? [...cls.classTypes] : [],
        totalOutputKj: kj,
        avgOutputW: isRide ? s.avgW! : null,
        avgCadence: isRide ? 76 + (idx % 4) * 2 : null,
        avgResistance: isRide ? 30 + (idx % 3) * 2 : null,
        avgHr: s.avgHr,
        maxHr: s.avgHr + (isRide ? 17 : 12),
        distanceKm: isRide ? Math.round(speedKmh! * (durationSec / 3600) * 100) / 100 : null,
        caloriesEst: calories,
        metrics: {
          source: "demo",
          hrZonesSec: { zone1: z1, zone2: z2, zone3: z3, zone4: 0, zone5: 0 },
          ...(isRide ? { maxOutputW: s.avgW! + 45 } : {}),
        },
      } satisfies PelotonWorkoutRecord;
    }).reverse();
  }

  async browseClasses(_tokens: PelotonTokens, q: BrowseQuery): Promise<PelotonClassRecord[]> {
    const discipline = q.discipline.toLowerCase();
    const wanted = (q.classTypeNames ?? []).map(norm);
    let list = CATALOG.filter((c) => c.discipline === discipline || (discipline === "running" && c.discipline === "walking"));
    if (q.durationSec) list = list.filter((c) => c.durationSec === q.durationSec);
    if (wanted.length) list = list.filter((c) => c.classTypes.some((t) => wanted.includes(norm(t))));
    const sortBy = q.sortBy ?? "popularity";
    list = [...list].sort((a, b) => {
      if (sortBy === "original_air_time") return Date.parse(b.originalAirTime ?? "") - Date.parse(a.originalAirTime ?? "");
      if (sortBy === "top_rated") return b.rating - a.rating;
      return b.popularity - a.popularity;
    });
    const limit = q.limit ?? 20;
    const page = q.page ?? 0;
    return list.slice(page * limit, page * limit + limit).map(toClassRecord);
  }

  async setStack(_tokens: PelotonTokens, classes: Array<{ id: string; joinToken: string | null }>): Promise<{ numClasses: number }> {
    return { numClasses: classes.length };
  }
}
