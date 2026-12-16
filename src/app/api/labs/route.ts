import { type NextRequest } from "next/server";
import { z } from "zod";
import { route } from "@/server/api";
import { MAX_LABS } from "@/integrations/fhir-labs";
import { deleteLabs, storeLabs } from "@/server/services/labs";
import { audit } from "@/server/services/audit";

const n = z.number().finite().nullable();
const s = (max: number) => z.string().trim().min(1).max(max).nullable();

/** Lab results the browser read from export.zip's clinical records, after the owner opted in. */
const Labs = z.object({
  labs: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        name: z.string().trim().min(1).max(200),
        loinc: s(20),
        value: n,
        valueText: s(200),
        unit: s(40),
        low: n,
        high: n,
        rangeText: s(200),
        flag: z.enum(["high", "low", "abnormal", "normal"]).nullable(),
        source: s(200),
      }),
    )
    .max(MAX_LABS),
});

export const POST = route(async (req: NextRequest) => {
  const { labs } = Labs.parse(await req.json());
  const r = await storeLabs(labs);
  await audit("labs.import", { received: labs.length, added: r.added });
  return { received: labs.length, added: r.added };
});

export const DELETE = route(async () => {
  const removed = await deleteLabs();
  await audit("labs.delete", { removed });
  return { removed };
});
