import { route, qs, ISO_DATE } from "@/server/api";
import { daySummary } from "@/server/services/nutrition";
import { getProfile, today } from "@/server/services/profile";
import { localTimeIn } from "@/core/dates";

export const GET = route(async (req) => {
  const d = qs(req, "date");
  const p = await getProfile();
  return daySummary(d && ISO_DATE.test(d) ? d : await today(), localTimeIn(p.timezone).hour);
});
