export const DEFAULT_AGENT_MODEL = "deepseek/deepseek-v4.1-flash";
export const OPTIONAL_AGENT_MODEL = "z-ai/glm-5.3-flash";
export const AGENT_MODEL_CHANGED_EVENT = "graph-agent-model-changed";

const STORAGE_KEY = "graph-agent-model";

function readStoredModel(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)?.trim();
    if (!value) return null;
    // Drop selections saved against the old local Unsloth backend.
    if (value.startsWith("unsloth/")) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

let selectedModel: string | null = readStoredModel();

/** Model override picked in the toolbar; null means use the server default. */
export function getSelectedModel(): string | null {
  return selectedModel;
}

export function setSelectedModel(model: string | null): void {
  const next = model?.trim() || null;
  selectedModel = next;

  if (typeof window !== "undefined") {
    try {
      if (next) window.localStorage.setItem(STORAGE_KEY, next);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Private mode or storage disabled; selection still works for this tab.
    }

    window.dispatchEvent(
      new CustomEvent(AGENT_MODEL_CHANGED_EVENT, { detail: next })
    );
  }
}
