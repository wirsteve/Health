import { z } from "zod";
import { route } from "@/server/api";
import { setBusyWeek } from "@/server/services/back-on-track";

/** Turn this week's busy setting on or off (D-063). */
export const POST = route(async (req) => {
  const b = z.object({ on: z.boolean() }).parse(await req.json());
  return setBusyWeek(b.on);
});
