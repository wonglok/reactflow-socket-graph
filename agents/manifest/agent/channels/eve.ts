import type { AuthFn } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

const PROJECT_PATTERN = /^[a-z0-9][a-z0-9_-]*$/i;

/**
 * Only the Graph Idea Nitro server calls this agent. It sends the project slug
 * in `x-eve-project` so the sandbox can open the matching workspace; when
 * `EVE_API_TOKEN` is set, the same token must arrive in `x-eve-token`.
 */
const graphAppAuth: AuthFn<Request> = async (request) => {
  const expectedToken = process.env.EVE_API_TOKEN?.trim();
  if (expectedToken) {
    const token = request.headers.get("x-eve-token")?.trim();
    if (token !== expectedToken) return null;
  }

  const project = request.headers.get("x-eve-project")?.trim();
  if (!project || !PROJECT_PATTERN.test(project)) return null;

  return {
    attributes: { project },
    authenticator: "graph-app",
    principalId: `graph-app:${project}`,
    principalType: "service",
  };
};

export default eveChannel({ auth: [graphAppAuth] });
