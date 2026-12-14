import type { LlmProvider } from "../types";
import { AnthropicProvider } from "./anthropic";
import { OpenAICompatibleProvider } from "./openai-compatible";

export interface LlmConfig {
  provider: "anthropic" | "openai_compatible" | "none";
  model?: string;
  anthropicApiKey?: string;
  baseURL?: string;
  apiKey?: string;
}

/** Returns null when no LLM is configured — the app then uses deterministic coaching only. */
export function createLlmProvider(cfg: LlmConfig): LlmProvider | null {
  switch (cfg.provider) {
    case "anthropic":
      return new AnthropicProvider(cfg.model || "claude-opus-5-5", { apiKey: cfg.anthropicApiKey });
    case "openai_compatible":
      if (!cfg.baseURL || !cfg.model) return null;
      return new OpenAICompatibleProvider(cfg.model, { baseURL: cfg.baseURL, apiKey: cfg.apiKey });
    default:
      return null;
  }
}

let override: LlmProvider | null | undefined;
/** Tests can inject a fake provider. */
export function setLlmOverride(p: LlmProvider | null | undefined) {
  override = p;
}

export function getLlm(): LlmProvider | null {
  if (override !== undefined) return override;
  return createLlmProvider({
    provider: (process.env.LLM_PROVIDER as LlmConfig["provider"]) ?? "none",
    model: process.env.LLM_MODEL,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    baseURL: process.env.OPENAI_COMPATIBLE_BASE_URL,
    apiKey: process.env.OPENAI_COMPATIBLE_API_KEY,
  });
}
