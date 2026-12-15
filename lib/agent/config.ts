// Picks the AI provider from environment variables.
// No key set -> demo mode with built-in rules, so the app works right after cloning.

export type Provider = "anthropic" | "openai" | "demo";

export interface AiConfig {
  provider: Provider;
  model: string;
  label: string; // shown in the UI, e.g. "Anthropic · claude-opus-5-5"
}

export function getAiConfig(): AiConfig {
  const requested = (process.env.AI_PROVIDER || "").toLowerCase().trim();
  const hasAnthropic = Boolean(process.env.ANTHROPIC_API_KEY);
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);

  const provider: Provider =
    requested === "demo"
      ? "demo"
      : requested === "anthropic" && hasAnthropic
        ? "anthropic"
        : requested === "openai" && hasOpenAi
          ? "openai"
          : hasAnthropic
            ? "anthropic"
            : hasOpenAi
              ? "openai"
              : "demo";

  if (provider === "anthropic") {
    const model = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
    return { provider, model, label: `Anthropic · ${model}` };
  }
  if (provider === "openai") {
    const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
    return { provider, model, label: `OpenAI-compatible · ${model}` };
  }
  return { provider: "demo", model: "rules", label: "Demo mode (built-in rules)" };
}
