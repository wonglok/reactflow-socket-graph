import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { defineAgent } from "eve";

async function safeNetworkFetch(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1]
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : String(error ?? "");
    throw new Error(
      `Network request to the model provider failed${message ? `: ${message}` : ""}.`,
      { cause: error }
    );
  }
}

const openrouter = createOpenAICompatible({
  name: "openrouter",
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY ?? "",
  includeUsage: true,
  fetch: safeNetworkFetch,
});

export default defineAgent({
  model: openrouter("deepseek/deepseek-v4.1-flash"),
  // OpenRouter models are outside the AI Gateway catalog, so eve cannot look
  // this up. 128K matches the model's context window.
  modelContextWindowTokens: 128_000,
});
