import { z, type ZodType } from "zod";

/**
 * A small Model Context Protocol server (JSON-RPC over Streamable HTTP, JSON
 * responses only). Read-only tools; no sampling, resources or prompts. Pure:
 * the route supplies the tools and does the authentication.
 */

export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const SERVER_INFO = { name: "fitness-coach", title: "Fitness coach", version: "1.0.0" };

/** Sent to Claude at the start: the app's ground rules, so answers stay within them. */
export const SERVER_INSTRUCTIONS = [
  "Read-only data from the user's own fitness and nutrition coach app.",
  "The app calculates every target, plan and class choice. Repeat its numbers instead of working out new targets, and suggest changing the plan in the app, where its rules apply.",
  "Calorie and nutrient numbers are estimates; say so.",
  "The household avoids peanuts and tree nuts: never suggest foods that contain them, and never call a product nut-free. Calorie targets are for the user only, never for children.",
  "Don't diagnose conditions, prescribe, or advise on medication or supplements, and don't suggest very-low-calorie diets, detoxes or fasting.",
  "If the user mentions chest pain, fainting, severe shortness of breath, a racing or irregular heartbeat or sudden severe pain, tell them to stop exercising and get medical help now.",
  "A Peloton class is real only if it appears in a tool result with a link; don't name or link other classes.",
].join(" ");

export interface McpTool {
  name: string;
  title: string;
  description: string;
  input: ZodType;
  run(args: unknown): Promise<unknown>;
}

type Id = string | number | null;
interface Req {
  jsonrpc?: unknown;
  id?: Id;
  method?: unknown;
  params?: unknown;
}

export type RpcResponse = { jsonrpc: "2.0"; id: Id; result: unknown } | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string } };

const err = (id: Id, code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } });
const ok = (id: Id, result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result });

export function negotiateVersion(requested: unknown): string {
  return typeof requested === "string" && SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0]!;
}

function inputSchema(t: McpTool): Record<string, unknown> {
  const s = z.toJSONSchema(t.input, { io: "input" }) as Record<string, unknown>;
  delete s.$schema;
  return { type: "object", properties: {}, ...s };
}

export interface ToolErrorHandler {
  /** Return a message the user may see for an expected error, or null to report a generic failure. */
  (e: unknown): string | null;
}

async function callTool(id: Id, tools: McpTool[], params: unknown, onError: ToolErrorHandler): Promise<RpcResponse> {
  const p = (params ?? {}) as { name?: unknown; arguments?: unknown };
  const tool = tools.find((t) => t.name === p.name);
  if (!tool) return err(id, -32602, `Unknown tool: ${String(p.name).slice(0, 60)}`);
  const parsed = tool.input.safeParse(p.arguments ?? {});
  if (!parsed.success) {
    return ok(id, { isError: true, content: [{ type: "text", text: `Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}` }] });
  }
  try {
    const out = await tool.run(parsed.data);
    return ok(id, { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out });
  } catch (e) {
    const msg = onError(e);
    return ok(id, { isError: true, content: [{ type: "text", text: msg ?? "The coach app couldn't read that just now. Try again in a minute." }] });
  }
}

async function handleOne(m: Req, tools: McpTool[], onError: ToolErrorHandler): Promise<RpcResponse | null> {
  const isRequest = m.id !== undefined && m.id !== null;
  if (m.jsonrpc !== "2.0" || typeof m.method !== "string") return isRequest ? err(m.id!, -32600, "Invalid request") : null;
  // Notifications (no id) get no reply.
  if (!isRequest) return null;
  const id = m.id!;
  switch (m.method) {
    case "initialize": {
      const v = negotiateVersion((m.params as { protocolVersion?: unknown } | undefined)?.protocolVersion);
      return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: SERVER_INSTRUCTIONS });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, {
        tools: tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: inputSchema(t), annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } })),
      });
    case "tools/call":
      return callTool(id, tools, m.params, onError);
    default:
      return err(id, -32601, `Method not found: ${m.method.slice(0, 60)}`);
  }
}

/**
 * Handle one HTTP POST body. Returns null when nothing needs a reply (only
 * notifications or responses), which the route sends as 202 Accepted.
 */
export async function handleMcp(body: unknown, tools: McpTool[], onError: ToolErrorHandler = () => null): Promise<RpcResponse | RpcResponse[] | null> {
  if (Array.isArray(body)) {
    if (!body.length) return err(null, -32600, "Empty batch");
    const out = (await Promise.all(body.slice(0, 20).map((m) => handleOne((m ?? {}) as Req, tools, onError)))).filter((r): r is RpcResponse => r !== null);
    return out.length ? out : null;
  }
  if (!body || typeof body !== "object") return err(null, -32700, "Parse error");
  return handleOne(body as Req, tools, onError);
}
