import { defineHandler } from "nitro";
import { AgentConfigError, getAvailableModels } from "../agent";

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/** GET /api/models -> text models available on OpenRouter. */
export default defineHandler(async (event) => {
  if (event.req.method.toUpperCase() !== "GET") {
    return json({ error: "Use GET to list models." }, 405);
  }

  try {
    return await getAvailableModels();
  } catch (error) {
    return json(
      { error: (error as Error).message },
      error instanceof AgentConfigError ? 503 : 500
    );
  }
});
