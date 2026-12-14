import { NextResponse } from "next/server";
import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { exportAll, deleteData } from "@/server/services/privacy";

export const GET = route(async () => {
  const data = await exportAll();
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="coach-export-${data.exportedAt.slice(0, 10)}.json"`, "Cache-Control": "no-store" },
  });
});

export const POST = route(async (req) => {
  const b = await body(req, z.object({ scope: z.enum(["everything", "health", "nutrition", "training", "coach", "integrations"]), confirm: z.string() }));
  if (b.confirm !== "DELETE") throw new HttpError(400, 'Type DELETE to confirm.');
  return deleteData(b.scope);
});
