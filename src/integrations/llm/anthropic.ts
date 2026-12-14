import Anthropic from "@anthropic-ai/sdk";
import type { LlmImage, LlmMessage, LlmProvider } from "../types";

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5)/;

export type Effort = "low" | "medium" | "high";

/**
 * Claude via the official Anthropic SDK. Default model: claude-opus-5-5 (configurable
 * with LLM_MODEL, e.g. claude-haiku-5-5 for lower cost). Thinking is adaptive (always on
 * for Opus 5.5); depth is controlled with `effort`.
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private client: Anthropic;
  constructor(
    readonly model: string = "claude-opus-5-5",
    opts: { apiKey?: string; effort?: Effort; client?: Anthropic } = {},
    private readonly effort: Effort = opts.effort ?? "medium",
  ) {
    this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey, maxRetries: 2, timeout: 120_000 });
  }

  private useFallbacks() {
    return FALLBACK_MODELS.test(this.model) && process.env.LLM_DISABLE_FALLBACKS !== "true";
  }

  private async create(params: {
    system: string;
    messages: Anthropic.Beta.BetaMessageParam[];
    maxTokens: number;
    format?: Record<string, unknown>;
  }): Promise<string> {
    const res = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: params.maxTokens,
      system: [{ type: "text", text: params.system, cache_control: { type: "ephemeral" } }],
      messages: params.messages,
      output_config: { effort: this.effort, ...(params.format ? { format: { type: "json_schema" as const, schema: params.format } } : {}) },
      ...(this.useFallbacks() ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    });
    if (res.stop_reason === "refusal") {
      throw new Error("The AI model declined this request.");
    }
    const text = res.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!text) throw new Error(`Empty response from model (stop_reason: ${res.stop_reason}).`);
    return text;
  }

  async chat(opts: { system: string; messages: LlmMessage[]; maxTokens?: number }): Promise<string> {
    return this.create({ system: opts.system, messages: opts.messages, maxTokens: opts.maxTokens ?? 4000 });
  }

  async json<T>(opts: { system: string; prompt: string; images?: LlmImage[]; schema: Record<string, unknown>; maxTokens?: number }): Promise<T> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(opts.images ?? []).map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 } })),
      { type: "text" as const, text: opts.prompt },
    ];
    const text = await this.create({ system: opts.system, messages: [{ role: "user", content }], maxTokens: opts.maxTokens ?? 4000, format: opts.schema });
    return JSON.parse(text) as T;
  }
}
