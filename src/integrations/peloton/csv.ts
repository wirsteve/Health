/**
 * Parser for the official Peloton website "Download Workouts" CSV export
 * (members.onepeloton.com → profile → Workouts → Download Workouts).
 * No network, no dependencies; tolerant of missing/extra/reordered columns.
 */
import type { PelotonWorkoutRecord } from "../types";

const MI_TO_KM = 1.609344;

/** Minimal RFC 4180 parser: quoted fields, escaped quotes (""), commas/newlines in quotes, CRLF/LF. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  while (i < s.length) {
    const ch = s[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field === "") {
      inQuotes = true;
      i++;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      i++;
    } else if (ch === "\r" || ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i += ch === "\r" && s[i + 1] === "\n" ? 2 : 1;
    } else {
      field += ch;
      i++;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0]!.trim() === ""));
}

/** Hours offset from UTC for timezone abbreviations seen in the export. */
const TZ_ABBREV_HOURS: Record<string, number> = {
  UTC: 0, GMT: 0, Z: 0,
  EST: -5, EDT: -4,
  CST: -6, CDT: -5,
  MST: -7, MDT: -6,
  PST: -8, PDT: -7,
  AKST: -9, AKDT: -8,
  HST: -10,
};

/**
 * Parse "2024-01-15 06:30 (EST)", "2024-01-15 06:30 (-05)", "(+05:30)", "(-0500)".
 * Missing zone → treated as UTC. Returns null if unparseable.
 */
export function parsePelotonTimestamp(raw: string): Date | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:\(\s*([^)]*?)\s*\)|([A-Za-z]{1,5}|[+-]\d{1,2}(?::?\d{2})?))?\s*$/.exec(raw);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, zoneParen, zoneBare] = m;
  const zone = (zoneParen ?? zoneBare ?? "").toUpperCase();
  let offsetMin = 0;
  if (zone) {
    if (zone in TZ_ABBREV_HOURS) offsetMin = TZ_ABBREV_HOURS[zone]! * 60;
    else {
      const z = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(zone);
      if (!z) return null;
      offsetMin = (z[1] === "-" ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3] ?? 0));
    }
  }
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const utcMs = Date.UTC(Number(y), month - 1, day, hour, minute, Number(sec ?? 0)) - offsetMin * 60_000;
  return Number.isFinite(utcMs) ? new Date(utcMs) : null;
}

/** Stable 64-bit FNV-1a hash as 16 hex chars (pure JS; works in browser and Node). */
function fnv1a64(input: string): string {
  let h = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const bytes = new TextEncoder().encode(input);
  for (const b of bytes) {
    h ^= BigInt(b);
    h = (h * prime) & 0xffffffffffffffffn;
  }
  return h.toString(16).padStart(16, "0");
}

const normHeader = (h: string) => h.trim().toLowerCase().replace(/\s+/g, " ");

function num(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const t = raw.trim().replace(/,/g, "").replace(/%$/, "").trim();
  if (t === "" || t === "--" || t.toLowerCase() === "n/a") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const text = (raw: string | undefined): string | null => {
  const t = raw?.trim();
  return t ? t : null;
};

export function parsePelotonCsv(input: string): { records: PelotonWorkoutRecord[]; errors: string[] } {
  const errors: string[] = [];
  const rows = parseCsvRows(input);
  if (rows.length === 0) return { records: [], errors: ["The file is empty."] };

  const header = rows[0]!.map(normHeader);
  const col = (...names: string[]): number => {
    for (const n of names) {
      const idx = header.indexOf(normHeader(n));
      if (idx >= 0) return idx;
    }
    return -1;
  };
  const C = {
    timestamp: col("Workout Timestamp"),
    liveOnDemand: col("Live/On-Demand"),
    instructor: col("Instructor Name"),
    length: col("Length (minutes)"),
    discipline: col("Fitness Discipline"),
    type: col("Type"),
    title: col("Title"),
    classTimestamp: col("Class Timestamp"),
    totalOutput: col("Total Output"),
    avgWatts: col("Avg. Watts"),
    avgResistance: col("Avg. Resistance"),
    avgCadence: col("Avg. Cadence (RPM)", "Avg. Cadence"),
    speedMph: col("Avg. Speed (mph)"),
    speedKph: col("Avg. Speed (kph)"),
    distanceMi: col("Distance (mi)"),
    distanceKm: col("Distance (km)"),
    calories: col("Calories Burned"),
    avgHr: col("Avg. Heartrate", "Avg. Heart Rate"),
    avgIncline: col("Avg. Incline"),
    paceMi: col("Avg. Pace (min/mi)"),
    paceKm: col("Avg. Pace (min/km)"),
  };
  if (C.timestamp < 0) {
    return { records: [], errors: ['Missing required column "Workout Timestamp" — is this the Peloton "Download Workouts" CSV?'] };
  }

  const records: PelotonWorkoutRecord[] = [];
  const seen = new Set<string>();
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r]!;
    const get = (idx: number) => (idx >= 0 ? row[idx] : undefined);
    const lineNo = r + 1;
    const tsRaw = (get(C.timestamp) ?? "").trim();
    if (!tsRaw && row.every((f) => f.trim() === "")) continue;
    const startedAt = parsePelotonTimestamp(tsRaw);
    if (!startedAt) {
      errors.push(`Row ${lineNo}: could not parse Workout Timestamp "${tsRaw.slice(0, 40)}"`);
      continue;
    }
    const disciplineRaw = text(get(C.discipline)) ?? "other";
    const discipline = disciplineRaw.toLowerCase().replace(/\s+/g, "_");
    const title = text(get(C.title));
    const lengthMin = num(get(C.length));
    const durationSec = lengthMin !== null && lengthMin > 0 ? Math.round(lengthMin * 60) : 0;

    let distanceKm: number | null = null;
    const mi = num(get(C.distanceMi));
    const km = num(get(C.distanceKm));
    if (mi !== null) distanceKm = Math.round(mi * MI_TO_KM * 1000) / 1000;
    else if (km !== null) distanceKm = km;

    const type = text(get(C.type));
    const hr = num(get(C.avgHr));
    const speedMph = num(get(C.speedMph));
    const speedKph = num(get(C.speedKph));
    const metrics: Record<string, unknown> = { source: "csv" };
    const liveOnDemand = text(get(C.liveOnDemand));
    if (liveOnDemand) metrics.liveOrOnDemand = liveOnDemand;
    const classTs = text(get(C.classTimestamp));
    if (classTs) metrics.classTimestamp = classTs;
    if (speedMph !== null) metrics.avgSpeed = { value: speedMph, unit: "mph" };
    else if (speedKph !== null) metrics.avgSpeed = { value: speedKph, unit: "kph" };
    const incline = num(get(C.avgIncline));
    if (incline !== null) metrics.avgIncline = incline;
    const paceMi = text(get(C.paceMi));
    const paceKm = text(get(C.paceKm));
    if (paceMi) metrics.avgPace = { value: paceMi, unit: "min/mi" };
    else if (paceKm) metrics.avgPace = { value: paceKm, unit: "min/km" };

    let externalId = `csv-${fnv1a64(`${tsRaw}|${title ?? ""}|${discipline}`)}`;
    // Two identical rows (same timestamp/title/discipline) would collide: disambiguate deterministically.
    for (let n = 2; seen.has(externalId); n++) externalId = `csv-${fnv1a64(`${tsRaw}|${title ?? ""}|${discipline}|${n}`)}`;
    seen.add(externalId);

    records.push({
      externalId,
      startedAt,
      durationSec,
      discipline,
      title,
      instructor: text(get(C.instructor)),
      classId: null,
      classDurationSec: durationSec || null,
      difficulty: null,
      classTypes: type ? [type] : [],
      totalOutputKj: num(get(C.totalOutput)),
      avgOutputW: num(get(C.avgWatts)),
      avgCadence: num(get(C.avgCadence)),
      avgResistance: num(get(C.avgResistance)),
      avgHr: hr !== null && hr > 0 ? hr : null,
      maxHr: null,
      distanceKm,
      caloriesEst: num(get(C.calories)),
      metrics,
    });
  }
  return { records, errors };
}
