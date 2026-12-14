import { z } from "zod";
import { route, body } from "@/server/api";
import { setClearanceObtained } from "@/server/services/profile";
import { regenerateWeek } from "@/server/services/training";
import { today } from "@/server/services/profile";
import { weekStart } from "@/core/dates";

export const POST = route(async (req) => {
  const { obtained } = await body(req, z.object({ obtained: z.boolean() }));
  await setClearanceObtained(obtained);
  await regenerateWeek(weekStart(await today()), obtained ? "Medical clearance confirmed" : "Medical clearance removed");
  return { ok: true };
});
