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

  let jsonMode = Boolean(req.jsonSchema);
  let res = await sendWithRateLimitRetry(() => send(jsonMode));
  // Some compatible servers don't support response_format; retry without it.
  if (res.status === 400 && jsonMode) {
    jsonMode = false;
    res = await sendWithRateLimitRetry(() => send(jsonMode));
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI-compatible API error ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error("The model returned an empty answer.");
  return text;
}

// ---------------- Rate limits ----------------

const MAX_RATE_LIMIT_RETRIES = 6;
const MAX_WAIT_MS = 30_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Free tiers (e.g. Groq's tokens-per-minute limit) often answer 429 when several
 * tickets run at once. Wait as long as the server asks, then try again, instead of
 * falling back to the demo rules straight away.
 */
async function sendWithRateLimitRetry(send: () => Promise<Response>): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const res = await send();
    if (res.status !== 429 || attempt > MAX_RATE_LIMIT_RETRIES) return res;

    const body = await res.text().catch(() => "");
    await sleep(Math.min(rateLimitDelayMs(res, body, attempt), MAX_WAIT_MS));
  }
}

/** Uses the server's hint (Retry-After header or "try again in 1.7s") plus jitter, so parallel calls spread out. */
function rateLimitDelayMs(res: Response, body: string, attempt: number): number {
  const header = Number(res.headers.get("retry-after"));
  const hinted = body.match(/try again in ([\d.]+)\s*(ms|s)\b/i);
  const suggested =
    Number.isFinite(header) && header > 0
      ? header * 1000
      : hinted
        ? Number(hinted[1]) * (hinted[2].toLowerCase() === "ms" ? 1 : 1000)
        : 2000 * attempt;
  return suggested + Math.random() * 1500 * attempt;
}
