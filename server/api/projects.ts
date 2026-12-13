import { defineHandler } from "nitro";
import {
  JsonDbError,
  listProjects,
  saveProjectMetadata,
  saveProjectSource,
  trashProject,
} from "../jsonDatabase";

const MAX_BODY_BYTES = 2_000_000;

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

/**
 * GET  /api/projects -> projects with a JSON database on disk
 * POST /api/projects -> save the editor manifest for { project, source, title }
 */
export default defineHandler(async (event) => {
  const method = event.req.method.toUpperCase();
  const url = new URL(event.req.url);

  if (method === "DELETE") {
    const project = url.searchParams.get("project") ?? "";
    try {
      const trashed = await trashProject(project);
      return json({ ok: true, ...trashed });
    } catch (error) {
      const status = error instanceof JsonDbError ? 400 : 500;
      return json({ error: (error as Error).message }, status);
    }
  }

  if (method === "GET") {
    try {
      return json({ projects: await listProjects() });
    } catch (error) {
      return json({ error: (error as Error).message }, 500);
    }
  }

  if (method !== "POST" && method !== "PATCH") {
    return json(
      {
        error:
          "Use GET to list, POST to save a manifest, PATCH for metadata, or DELETE to trash a project.",
      },
      405
    );
  }

  const contentLength = Number(
    event.req.headers.get("content-length") ?? "0"
  );
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: "Manifest is too large (max 2 MB)." }, 413);
  }

  let body: Record<string, unknown>;
  try {
    body = (await event.req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Request body must be valid JSON." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Request body must be a JSON object." }, 400);
  }

  const project = typeof body.project === "string" ? body.project : "";

  try {
    if (method === "PATCH") {
      const saved = await saveProjectMetadata(project, {
        ...(typeof body.title === "string" ? { title: body.title } : {}),
        ...(typeof body.description === "string"
          ? { description: body.description }
          : {}),
        ...(typeof body.harnessModel === "string"
          ? { harnessModel: body.harnessModel }
          : {}),
        ...(typeof body.slug === "string" ? { slug: body.slug } : {}),
      });
      return json({ ok: true, ...saved });
    }

    if (typeof body.source !== "string") {
      return json({ error: 'A "source" string is required.' }, 400);
    }

    const title = typeof body.title === "string" ? body.title : undefined;
    const saved = await saveProjectSource(project, body.source, title);
    return json({ ok: true, ...saved });
  } catch (error) {
    const status = error instanceof JsonDbError ? 400 : 500;
    return json({ error: (error as Error).message }, status);
  }
});
