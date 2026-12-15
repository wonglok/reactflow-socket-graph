import { create } from "zustand";
import {
  deleteTrashPermanently,
  listTrash,
  restoreTrashItems,
  type TrashActionResult,
  type TrashActionFailure,
  type TrashItem,
} from "../lib/trash";

export interface TrashStoreState {
  items: TrashItem[];
  loading: boolean;
  /** True while a restore or permanent delete request is in flight. */
  busy: boolean;
  error: string | null;
  notice: string | null;
  selectedIds: string[];

  load: () => Promise<void>;
  toggle: (id: string) => void;
  toggleAll: () => void;
  setSelected: (ids: string[]) => void;
  clearSelection: () => void;
  restoreSelected: (ids?: string[]) => Promise<void>;
  deleteSelected: (ids?: string[]) => Promise<void>;
  clearMessages: () => void;
}

function uniqueIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (typeof id !== "string" || id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function joinedErrors(messages: string[]): string | null {
  const nonEmpty = messages.filter((message) => message.trim().length > 0);
  return nonEmpty.length > 0 ? nonEmpty.join(" ") : null;
}

export const useTrashStore = create<TrashStoreState>((set, get) => {
  /** Reload items from the server, dropping any selection that no longer exists. */
  const refreshItems = async (): Promise<void> => {
    const nextItems = await listTrash();
    set((state) => {
      const nextIds = new Set(nextItems.map((item) => item.id));
      return {
        items: nextItems,
        selectedIds: state.selectedIds.filter((id) => nextIds.has(id)),
      };
    });
  };

  const labelForId = (id: string): string => {
    const item = get().items.find((entry) => entry.id === id);
    return item?.title?.trim() || item?.project || id;
  };

  const runAction = async (
    requestedIds: string[] | undefined,
    action: "restore" | "delete"
  ): Promise<void> => {
    const state = get();
    if (state.busy) return;

    const knownIds = new Set(state.items.map((item) => item.id));
    const requested = uniqueIds(requestedIds ?? state.selectedIds).filter(
      (id) => knownIds.has(id)
    );
    if (requested.length === 0) return;

    const requestedSet = new Set(requested);
    const labels = new Map<string, string>();
    for (const id of requested) {
      labels.set(id, labelForId(id));
    }

    set({ busy: true, error: null, notice: null });

    let result: TrashActionResult;
    try {
      result =
        action === "restore"
          ? await restoreTrashItems(requested)
          : await deleteTrashPermanently(requested);
    } catch (err) {
      set({ error: errorMessage(err), busy: false });
      return;
    }

    const failed: TrashActionFailure[] = Array.isArray(result.failed)
      ? result.failed
      : [];
    const failedIds = new Set(failed.map((failure) => failure.id));

    const reportedSucceeded =
      action === "restore" ? result.restored : result.deleted;

    let succeededIds: string[];
    if (Array.isArray(reportedSucceeded)) {
      succeededIds = uniqueIds(reportedSucceeded).filter((id) =>
        requestedSet.has(id)
      );
    } else if (failed.length > 0) {
      succeededIds = requested.filter((id) => !failedIds.has(id));
    } else if (result.ok) {
      succeededIds = requested;
    } else {
      succeededIds = [];
    }

    const succeededSet = new Set(succeededIds);

    // Drop succeeded items and clear their selection right away; the reload
    // below reconciles the list with the server.
    set((current) => ({
      items: current.items.filter((item) => !succeededSet.has(item.id)),
      selectedIds: current.selectedIds.filter((id) => !succeededSet.has(id)),
    }));

    let reloadError: string | null = null;
    try {
      await refreshItems();
    } catch (err) {
      reloadError = `Failed to refresh the trash list: ${errorMessage(err)}`;
    }

    const errorParts: string[] = [];
    for (const failure of failed) {
      const label = labels.get(failure.id) ?? failure.id;
      errorParts.push(
        action === "restore"
          ? `Failed to restore ${label}: ${failure.error}`
          : `Failed to delete ${label}: ${failure.error}`
      );
    }

    if (succeededIds.length === 0 && failed.length === 0) {
      errorParts.push(
        action === "restore"
          ? "Failed to restore the selected project(s)."
          : "Failed to permanently delete the selected item(s)."
      );
    }

    if (reloadError) errorParts.push(reloadError);

    let nextNotice: string | null = null;
    if (succeededIds.length > 0) {
      nextNotice =
        action === "restore"
          ? `Restored ${plural(succeededIds.length, "project", "projects")}.`
          : `Permanently deleted ${plural(
              succeededIds.length,
              "item",
              "items"
            )}.`;
    }

    set({
      busy: false,
      notice: nextNotice,
      error: joinedErrors(errorParts),
    });
  };

  return {
    items: [],
    loading: false,
    busy: false,
    error: null,
    notice: null,
    selectedIds: [],

    load: async () => {
      set({ loading: true, error: null });
      try {
        const nextItems = await listTrash();
        set((state) => {
          const nextIds = new Set(nextItems.map((item) => item.id));
          return {
            items: nextItems,
            selectedIds: state.selectedIds.filter((id) => nextIds.has(id)),
            loading: false,
          };
        });
      } catch (err) {
        set({ error: errorMessage(err), loading: false });
      }
    },

    toggle: (id) =>
      set((state) => {
        if (!state.items.some((item) => item.id === id)) return {};
        return {
          selectedIds: state.selectedIds.includes(id)
            ? state.selectedIds.filter((selected) => selected !== id)
            : [...state.selectedIds, id],
        };
      }),

    toggleAll: () =>
      set((state) => {
        const allIds = state.items.map((item) => item.id);
        const selected = new Set(state.selectedIds);
        const allSelected =
          allIds.length > 0 && allIds.every((id) => selected.has(id));
        return { selectedIds: allSelected ? [] : allIds };
      }),

    setSelected: (ids) =>
      set((state) => {
        const knownIds = new Set(state.items.map((item) => item.id));
        return {
          selectedIds: uniqueIds(ids).filter((id) => knownIds.has(id)),
        };
      }),

    clearSelection: () => set({ selectedIds: [] }),

    restoreSelected: (ids) => runAction(ids, "restore"),

    deleteSelected: (ids) => runAction(ids, "delete"),

    clearMessages: () => set({ error: null, notice: null }),
  };
});
