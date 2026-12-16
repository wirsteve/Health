import { type NextRequest } from "next/server";
import { z } from "zod";
import { route, HttpError } from "@/server/api";
import { importExportFile, storeHealthImport } from "@/server/services/health-import";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const MetricKind = z.enum(["resting_hr", "hrv_sdnn", "vo2max", "body_fat_pct", "sleep_hours", "steps", "active_kcal", "diet_kcal", "diet_protein_g", "diet_carbs_g", "diet_fat_g", "diet_fiber_g"]);
const num = z.number().finite();

/** What the browser sends after reading export.zip on the phone: daily numbers and workouts, never the file. */
const Parsed = z.object({
  weights: z.array(z.object({ date: Day, weightKg: num.min(30).max(300) })).max(5_000),
  metrics: z.array(z.object({ date: Day, kind: MetricKind, value: num.min(0).max(100_000) })).max(50_000),
  workouts: z
    .array(
      z.object({
        externalId: z.string().min(1).max(120),
        startedAt: z.iso.datetime(),
        durationSec: z.number().int().positive().max(86_400),
        discipline: z.string().min(1).max(40),
        caloriesEst: num.nullable(),
        distanceKm: num.nullable(),
        avgHr: num.nullable(),
        sourceName: z.string().max(200).nullable(),
      }),
    )
    .max(10_000),
  stats: z.object({ recordsSeen: z.number().int().min(0), recordsUsed: z.number().int().min(0), skipped: z.number().int().min(0) }),
});

/**
 * Apple Health history. The settings page reads export.zip in the browser and posts only the daily
 * numbers as JSON, because the file itself (often hundreds of MB) is far over a hosting platform's
 * upload limit. A multipart upload of the file still works where the server accepts large bodies.
 */
export const POST = route(async (req: NextRequest) => {
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    const p = Parsed.parse(await req.json());
    return storeHealthImport({ ...p, workouts: p.workouts.map((w) => ({ ...w, startedAt: new Date(w.startedAt) })) });
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose your export.zip file.");
  if (file.size > 1024 * 1024 * 1024) throw new HttpError(400, "File is larger than 1 GB. Export a shorter date range from the Health app.");
  const isZip = file.name.toLowerCase().endsWith(".zip");
  return importExportFile(Buffer.from(await file.arrayBuffer()), isZip);
});
