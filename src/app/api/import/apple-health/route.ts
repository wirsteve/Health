import { type NextRequest } from "next/server";
import { route, HttpError } from "@/server/api";
import { importExportFile } from "@/server/services/health-import";

/** Upload Apple Health export.zip (or export.xml). Parsed in a streaming fashion; the file is not stored. */
export const POST = route(async (req: NextRequest) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose your export.zip file.");
  if (file.size > 1024 * 1024 * 1024) throw new HttpError(400, "File is larger than 1 GB. Export a shorter date range from the Health app.");
  const isZip = file.name.toLowerCase().endsWith(".zip");
  return importExportFile(Buffer.from(await file.arrayBuffer()), isZip);
});
