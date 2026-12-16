import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { safeErrorMessage } from "./errors";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type Ctx = { params: Promise<Record<string, string>> };

/** Route wrapper: JSON in/out, consistent errors, never leaks stack traces. */
export function route<T>(fn: (req: NextRequest, params: Record<string, string>) => Promise<T>) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      const params = ctx?.params ? await ctx.params : {};
      const out = await fn(req, params);
      if (out instanceof Response) return out;
      return NextResponse.json(out ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof ZodError) return NextResponse.json({ error: "Invalid input", issues: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      // Database errors carry query parameters (health data): safeErrorMessage reduces them to a code.
      const msg = safeErrorMessage(e);
      console.error(`[api] ${req.method} ${req.nextUrl.pathname}:`, msg);
      // Messages from our own services are user-facing; keep them, but never include stacks.
      return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
    }
  };
}

export async function body<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "Expected a JSON body");
  }
  return schema.parse(json);
}

export function qs(req: NextRequest, key: string): string | undefined {
  return req.nextUrl.searchParams.get(key) ?? undefined;
}

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
