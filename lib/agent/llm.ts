// LLM providers: Anthropic (official SDK) or any OpenAI-compatible chat completions API.
// Each exposes the same two calls: plan a ticket, and write the final reply after a rejection.

import Anthropic from "@anthropic-ai/sdk";
import type { AiConfig } from "./config";

export interface LlmRequest {
  system: string;
  user: string;
  /** When set, ask for JSON matching this schema. */
  jsonSchema?: Record<string, unknown>;
}

export async function callLlm(config: AiConfig, req: LlmRequest): Promise<string> {
  if (config.provider === "anthropic") return callAnthropic(config.model, req);
  if (config.provider === "openai") return callOpenAiCompatible(config.model, req);
  throw new Error("No LLM provider configured (demo mode).");
}

// ---------------- Anthropic ----------------

let anthropicClient: Anthropic | null = null;

// Models that support server-side refusal fallbacks.
const FALLBACK_MODELS = ["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2"];

async function callAnthropic(model: string, req: LlmRequest): Promise<string> {
  anthropicClient ??= new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  const useFallbacks = FALLBACK_MODELS.includes(model);

  const response = await anthropicClient.beta.messages.create({
    model,
    max_tokens: 16000,
    system: req.system,
    messages: [{ role: "user", content: req.user }],
    output_config: {
      effort: "medium",
      ...(req.jsonSchema ? { format: { type: "json_schema", schema: req.jsonSchema } } : {}),
    },
    // If a safety classifier declines, the API retries on a fallback model in the same call.
    ...(useFallbacks ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });

  if (response.stop_reason === "refusal") throw new Error("The model declined to answer this ticket.");
  if (response.stop_reason === "max_tokens") throw new Error("The model's answer was cut off.");

  const text = response.content
    .filter((block) => block.type === "text")
    .map((block) => (block as { text: string }).text)
    .join("");
  if (!text.trim()) throw new Error("The model returned an empty answer.");
  return text;
}

// ---------------- OpenAI-compatible ----------------

async function callOpenAiCompatible(model: string, req: LlmRequest): Promise<string> {
  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");

  const send = (jsonMode: boolean) =>
    fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
        // json_object is the most widely supported JSON mode across compatible servers.
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: AbortSignal.timeout(90_000),
    });

  let res = await send(Boolean(req.jsonSchema));
  // Some compatible servers don't support response_format; retry without it.
  if (res.status === 400 && req.jsonSchema) res = await send(false);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI-compatible API error ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error("The model returned an empty answer.");
  return text;
}
