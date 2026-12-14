import { route, qs, ISO_DATE } from "@/server/api";
import { getWeek } from "@/server/services/training";
import { sessionView } from "@/server/services/briefings";
import { today } from "@/server/services/profile";

export const GET = route(async (req) => {
  const d = qs(req, "date");
  const date = d && ISO_DATE.test(d) ? d : await today();
  const w = await getWeek(date);
  return { weekStart: w.weekStart, sessions: await Promise.all(w.sessions.map(sessionView)) };
});
