import { route, qs, ISO_DATE, HttpError } from "@/server/api";
import { getBriefing, morningBriefing, eveningReview, weeklyBriefing, type BriefingKind } from "@/server/services/briefings";
import { today } from "@/server/services/profile";

async function target(req: Parameters<Parameters<typeof route>[0]>[0], p: Record<string, string>) {
  const kind = p.kind as BriefingKind;
  if (!["morning", "evening", "weekly", "post_workout"].includes(kind)) throw new HttpError(404, "Unknown briefing");
  const d = qs(req, "date");
  return { kind, date: d && ISO_DATE.test(d) ? d : await today() };
}

/** Reads a stored briefing. Never generates one: a plain link must not spend AI credit or write data. */
export const GET = route(async (req, p) => {
  const { kind, date } = await target(req, p);
  return { briefing: await getBriefing(date, kind) };
});

/** Generates the briefing if it doesn't exist yet (same-origin POST only, checked by the proxy). */
export const POST = route(async (req, p) => {
  const { kind, date } = await target(req, p);
  const existing = await getBriefing(date, kind);
  if (existing) return { briefing: existing };
  if (kind === "morning") return { briefing: await morningBriefing(date) };
  if (kind === "evening") return { briefing: await eveningReview(date) };
  if (kind === "weekly") return { briefing: await weeklyBriefing(date) };
  return { briefing: null };
});
