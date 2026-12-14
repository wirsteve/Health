import OpenAI from "openai";
import type { LlmImage, LlmMessage, LlmProvider } from "../types";

/**
 * Any OpenAI-compatible endpoint (e.g. a local Ollama or LM Studio server) for users who
 * prefer a self-hosted model. Quality of coaching depends heavily on the model chosen.
 */
export class OpenAICompatibleProvider implements LlmProvider {
  readonly name = "openai_compatible";
  private client: OpenAI;
  constructor(readonly model: string, opts: { baseURL: string; apiKey?: string }) {
    this.client = new OpenAI({ baseURL: opts.baseURL, apiKey: opts.apiKey ?? "not-needed", timeout: 120_000, maxRetries: 1 });
  }

  async chat(opts: { system: string; messages: LlmMessage[]; maxTokens?: number }): Promise<string> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      max_tokens: opts.maxTokens ?? 2000,
      messages: [{ role: "system", content: opts.system }, ...opts.messages],
    });
    const text = res.choices[0]?.message?.content?.trim();
    if (!text) throw new Error("Empty response from model.");
    return text;
  }

  async json<T>(opts: { system: string; prompt: string; images?: LlmImage[]; schema: Record<string, unknown>; maxTokens?: number }): Promise<T> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      max_tokens: opts.maxTokens ?? 2000,
      response_format: { type: "json_schema", json_schema: { name: "result", schema: opts.schema } },
      messages: [
        { role: "system", content: `${opts.system}\nRespond ONLY with JSON matching this schema: ${JSON.stringify(opts.schema)}` },
        {
          role: "user",
          content: [
            ...(opts.images ?? []).map((i) => ({ type: "image_url" as const, image_url: { url: `data:${i.mediaType};base64,${i.base64}` } })),
            { type: "text" as const, text: opts.prompt },
          ],
        },
      ],
    });
    const text = res.choices[0]?.message?.content ?? "";
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Model did not return JSON.");
    return JSON.parse(match[0]) as T;
  }
}
