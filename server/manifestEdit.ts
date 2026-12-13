export interface ManifestHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

/** Build the agent input for a manifest-editing turn. */
export function buildManifestInput(
  message: string,
  source?: string,
  history?: ManifestHistoryMessage[]
): string {
  const parts: string[] = [];

  if (source?.trim()) {
    parts.push(
      "Current manifest source:",
      "```text",
      source.replace(/\s+$/, ""),
      "```"
    );
  } else {
    parts.push("The manifest is currently empty. Create one.");
  }

  if (history && history.length > 0) {
    parts.push("Recent conversation:");
    for (const turn of history.slice(-8)) {
      parts.push(
        `${turn.role === "user" ? "User" : "Assistant"}: ${turn.content.slice(
          0,
          4000
        )}`
      );
    }
  }

  parts.push("User request:", message);
  return parts.join("\n");
}

/** Pull a fenced manifest out of a model reply, tolerating extra prose. */
export function extractManifestBlock(text: string): string | null {
  const fenced = text.match(
    /```(?:text|markdown|md)?[^\n]*\n([\s\S]*?)```/i
  );
  const fallback = /(^|\n)\s*###\s*node\s*:/i.test(text) ? text : "";
  const candidate = (fenced?.[1] ?? fallback).trim();
  if (!candidate) return null;

  const looksLikeManifest =
    /(^|\n)\s*###\s*node\s*:/i.test(candidate) ||
    /(^|\n)\s*##\s*(?:edges?|guard[ -]?rails?)\b/i.test(candidate);

  return looksLikeManifest ? `${candidate}\n` : null;
}
