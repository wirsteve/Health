import { route, qs, ISO_DATE, HttpError } from "@/server/api";
import { getBriefing, morningBriefing, eveningReview, weeklyBriefing, type BriefingKind } from "@/server/services/briefings";
import { today } from "@/server/services/profile";

export const GET = route(async (req, p) => {
  const kind = p.kind as BriefingKind;
  if (!["morning", "evening", "weekly", "post_workout"].includes(kind)) throw new HttpError(404, "Unknown briefing");
  const d = qs(req, "date");
  const date = d && ISO_DATE.test(d) ? d : await today();
  const existing = await getBriefing(date, kind);
  if (existing || req.nextUrl.searchParams.get("generate") !== "1") return { briefing: existing };
  if (kind === "morning") return { briefing: await morningBriefing(date) };
  if (kind === "evening") return { briefing: await eveningReview(date) };
  if (kind === "weekly") return { briefing: await weeklyBriefing(date) };
  return { briefing: null };
});
