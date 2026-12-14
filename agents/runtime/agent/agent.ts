import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { defineAgent } from "eve";

const openrouter = createOpenAICompatible({
  name: "openrouter",
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY ?? "",
  includeUsage: true,
});

export default defineAgent({
  model: openrouter("deepseek/deepseek-v4.1-flash"),
  // OpenRouter models are outside the AI Gateway catalog, so eve cannot look
  // this up. 128K matches the model's context window.
  modelContextWindowTokens: 400_000,
});
